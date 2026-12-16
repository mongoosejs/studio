'use strict';

// Gemini supports OpenAI's Chat Completions format: https://ai.google.dev/gemini-api/docs/openai
const baseURL = 'https://generativelanguage.googleapis.com/v1beta/openai';

/**
 * Make one Chat Completions request. Returns the response text, the messages to append to `messages` when
 * continuing the conversation, and any tool calls the model requested.
 */
exports.createMessage = async function createMessage(params) {
  const res = await postChatCompletion(params);
  const { choices } = await res.json();
  return toResult(choices[0].message);
};

/**
 * Same as `createMessage()`, but yields text as it arrives.
 */
exports.streamMessage = async function* streamMessage(params) {
  const res = await postChatCompletion(params, { stream: true });

  let content = '';
  const toolCalls = [];
  const toolCallsByIndex = new Map();
  for await (const chunk of readEvents(res.body)) {
    if (chunk.error) {
      throw new Error(chunk.error.message);
    }
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.content) {
      content += delta.content;
      yield delta.content;
    }
    for (const { index, ...part } of delta?.tool_calls ?? []) {
      const toolCall = toolCallsByIndex.get(index);
      // Gemini may reuse an index for parallel tool calls, so a new id also means a new tool call
      if (toolCall == null || (part.id && part.id !== toolCall.id)) {
        // Keep all properties: Gemini requires sending back the thought signature in `extra_content`
        const newToolCall = { ...part, function: { ...part.function, arguments: part.function.arguments ?? '' } };
        toolCalls.push(newToolCall);
        toolCallsByIndex.set(index, newToolCall);
      } else {
        toolCall.function.arguments += part.function?.arguments ?? '';
      }
    }
  }

  return toResult({
    role: 'assistant',
    content: content || null,
    ...(toolCalls.length > 0 && { tool_calls: toolCalls })
  });
};

exports.toToolResultMessages = function toToolResultMessages(toolResults) {
  return toolResults.map(({ toolCallId, content }) => ({ role: 'tool', tool_call_id: toolCallId, content }));
};

function postChatCompletion({ apiKey, model, system, messages, tools }, options) {
  return post(`${baseURL}/chat/completions`, { Authorization: `Bearer ${apiKey}` }, {
    model,
    messages: [{ role: 'system', content: system }, ...messages],
    tools: tools && Object.entries(tools).map(([name, { description, inputSchema }]) => ({
      type: 'function',
      function: { name, description, parameters: inputSchema }
    })),
    ...options
  });
}

function toResult(message) {
  return {
    text: message.content ?? '',
    messages: [message],
    toolCalls: (message.tool_calls ?? []).map(toolCall => ({
      toolCallId: toolCall.id,
      toolName: toolCall.function.name,
      input: parseArguments(toolCall.function.arguments)
    }))
  };
}

// Models occasionally generate invalid JSON. `executeToolCalls()` reports a null input back to the model.
function parseArguments(json) {
  try {
    return JSON.parse(json || '{}');
  } catch {
    return null;
  }
}

// Retries network errors, rate limits, and server errors with exponential backoff
async function post(url, headers, body) {
  const maxRetries = 2;
  for (let retries = 0; ; ++retries) {
    let res = null;
    let error = null;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body)
      });
    } catch (err) {
      error = new Error(`Cannot connect to Gemini: ${err.cause?.message || err.message}`, { cause: err });
    }

    if (res?.ok) {
      return res;
    }
    if (res != null) {
      // Do not set `error.status`: Express responds with `err.status`, so a 401 from Gemini would look like
      // the user is not logged in to Mongoose Studio.
      error = new Error(getErrorMessage(await res.text()) || `Gemini request failed with status ${res.status}`);
    }

    const isRetryable = res == null || [408, 409, 429].includes(res.status) || res.status >= 500;
    if (!isRetryable || retries >= maxRetries) {
      throw error;
    }
    const retryAfterMS = parseFloat(res?.headers.get('retry-after')) * 1000;
    const delayMS = retryAfterMS >= 0 && retryAfterMS < 60000 ? retryAfterMS : 2000 * 2 ** retries;
    await new Promise(resolve => setTimeout(resolve, delayMS));
  }
}

function getErrorMessage(text) {
  try {
    // Gemini's OpenAI-compatible endpoint sometimes wraps errors in an array
    const data = JSON.parse(text);
    return (Array.isArray(data) ? data[0] : data).error.message ?? text;
  } catch {
    return text;
  }
}

// Yield the parsed JSON `data` of each server-sent event
async function* readEvents(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice('data:'.length).trim() : '';
      if (data && data !== '[DONE]') {
        yield JSON.parse(data);
      }
    }
  }
}
