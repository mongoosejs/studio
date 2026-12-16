'use strict';

const defaultBaseURL = 'https://api.openai.com/v1';

/**
 * Make one Responses API request. Returns the response text, the messages to append to `messages` when continuing
 * the conversation, and any tool calls the model requested.
 *
 * Uses the Responses API because newer OpenAI models do not support tools with reasoning in Chat Completions.
 */
exports.createMessage = async function createMessage(params) {
  const res = await postResponse(params);
  const response = await res.json();
  if (response.error) {
    throw new Error(response.error.message);
  }
  return toResult(response);
};

/**
 * Same as `createMessage()`, but yields text as it arrives.
 */
exports.streamMessage = async function* streamMessage(params) {
  const res = await postResponse(params, { stream: true });

  for await (const event of readEvents(res.body)) {
    if (event.type === 'response.output_text.delta') {
      yield event.delta;
    } else if (event.type === 'response.completed' || event.type === 'response.incomplete') {
      return toResult(event.response);
    } else if (event.type === 'response.failed') {
      throw new Error(event.response.error.message);
    } else if (event.type === 'error') {
      throw new Error(event.error?.message ?? event.message);
    }
  }
  throw new Error('OpenAI response ended early');
};

exports.toToolResultMessages = function toToolResultMessages(toolResults) {
  return toolResults.map(({ toolCallId, content }) => ({
    type: 'function_call_output',
    call_id: toolCallId,
    output: content
  }));
};

function postResponse({ apiKey, model, system, messages, tools }, options) {
  const baseURL = process.env.OPENAI_BASE_URL || defaultBaseURL;
  return post(`${baseURL.replace(/\/$/, '')}/responses`, { Authorization: `Bearer ${apiKey}` }, {
    model,
    instructions: system,
    // Output items and tool results from previous steps have a `type`, send those back as is
    input: messages.map(message => message.type ? message : {
      role: message.role,
      content: message.content.map(part => part.text).join('')
    }),
    tools: tools && Object.entries(tools).map(([name, { description, inputSchema }]) => ({
      type: 'function',
      name,
      description,
      parameters: inputSchema,
      // Strict mode does not support optional parameters
      strict: false
    })),
    ...options
  });
}

function toResult({ output }) {
  return {
    text: output.
      filter(item => item.type === 'message').
      flatMap(item => item.content).
      filter(part => part.type === 'output_text').
      map(part => part.text).
      join(''),
    // Includes reasoning items, which OpenAI requires sending back along with their tool calls
    messages: output,
    toolCalls: output.filter(item => item.type === 'function_call').map(item => ({
      toolCallId: item.call_id,
      toolName: item.name,
      input: parseArguments(item.arguments)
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
      error = new Error(`Cannot connect to OpenAI: ${err.cause?.message || err.message}`, { cause: err });
    }

    if (res?.ok) {
      return res;
    }
    if (res != null) {
      // Do not set `error.status`: Express responds with `err.status`, so a 401 from OpenAI would look like
      // the user is not logged in to Mongoose Studio.
      error = new Error(getErrorMessage(await res.text()) || `OpenAI request failed with status ${res.status}`);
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
    return JSON.parse(text).error.message ?? text;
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
      if (data) {
        yield JSON.parse(data);
      }
    }
  }
}
