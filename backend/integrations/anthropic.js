'use strict';

const defaultBaseURL = 'https://api.anthropic.com/v1';
// Required by the Messages API. Thinking counts towards this limit, and all current models support at least 64k.
const maxTokens = 64000;

/**
 * Make one Messages API request. Returns the response text, the messages to append to `messages` when
 * continuing the conversation, and any tool calls the model requested.
 */
exports.createMessage = async function createMessage(params) {
  const res = await postMessage(params);
  const { content } = await res.json();
  return toResult(content);
};

/**
 * Same as `createMessage()`, but yields text as it arrives.
 */
exports.streamMessage = async function* streamMessage(params) {
  const res = await postMessage(params, { stream: true });

  // Collect every content block, not just text and tool calls: the API requires sending thinking blocks back
  // unmodified when returning tool results.
  const content = [];
  let inputJSON = '';
  for await (const event of readEvents(res.body)) {
    if (event.type === 'error') {
      throw new Error(event.error.message);
    } else if (event.type === 'content_block_start') {
      content[event.index] = event.content_block;
      inputJSON = '';
    } else if (event.type === 'content_block_delta') {
      const block = content[event.index];
      const { delta } = event;
      if (delta.type === 'text_delta') {
        block.text += delta.text;
        yield delta.text;
      } else if (delta.type === 'input_json_delta') {
        inputJSON += delta.partial_json;
      } else if (delta.type === 'thinking_delta') {
        block.thinking += delta.thinking;
      } else if (delta.type === 'signature_delta') {
        block.signature = delta.signature;
      }
    } else if (event.type === 'content_block_stop' && inputJSON) {
      content[event.index].input = parseInput(inputJSON);
      inputJSON = '';
    }
  }

  return toResult(content);
};

exports.toToolResultMessages = function toToolResultMessages(toolResults) {
  // Results for parallel tool calls must all be in one message
  return [{
    role: 'user',
    content: toolResults.map(({ toolCallId, content }) => ({ type: 'tool_result', tool_use_id: toolCallId, content }))
  }];
};

function postMessage({ apiKey, model, system, messages, tools }, options) {
  const baseURL = process.env.ANTHROPIC_BASE_URL || defaultBaseURL;
  const headers = { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' };
  return post(`${baseURL.replace(/\/$/, '')}/messages`, headers, {
    model,
    max_tokens: maxTokens,
    system,
    messages,
    tools: tools && Object.entries(tools).map(([name, { description, inputSchema }]) => ({
      name,
      description,
      input_schema: inputSchema
    })),
    ...options
  });
}

function toResult(content) {
  return {
    text: content.filter(block => block.type === 'text').map(block => block.text).join(''),
    // `input` must be an object, even if the model generated invalid JSON
    messages: [{
      role: 'assistant',
      content: content.map(block => block.type === 'tool_use' ? { ...block, input: block.input ?? {} } : block)
    }],
    toolCalls: content.filter(block => block.type === 'tool_use').map(block => ({
      toolCallId: block.id,
      toolName: block.name,
      input: block.input
    }))
  };
}

// The JSON is incomplete if the response hit `max_tokens`. `executeToolCalls()` reports a null input back to the model.
function parseInput(json) {
  try {
    return JSON.parse(json);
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
      error = new Error(`Cannot connect to Anthropic: ${err.cause?.message || err.message}`, { cause: err });
    }

    if (res?.ok) {
      return res;
    }
    if (res != null) {
      // Do not set `error.status`: Express responds with `err.status`, so a 401 from Anthropic would look like
      // the user is not logged in to Mongoose Studio.
      error = new Error(getErrorMessage(await res.text()) || `Anthropic request failed with status ${res.status}`);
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
