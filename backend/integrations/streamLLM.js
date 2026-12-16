'use strict';

const executeToolCalls = require('./executeToolCalls');
const getLLMProvider = require('./getLLMProvider');

const maxSteps = 50;
const defaultModels = {
  OpenAI: 'gpt-4o-mini',
  Anthropic: 'claude-haiku-4-5-20251001',
  Gemini: 'gemini-3.1-pro-preview'
};

/**
 * Stream a response from the LLM, executing any tool calls until the model is done.
 * Yields strings for text, `{ toolCall }` when the model calls a tool, and `{ toolResult }` when the tool finishes.
 */
module.exports = async function* streamLLM(messages, system, options) {
  const { integration, apiKey, model } = getLLMProvider(options, defaultModels);
  const tools = options.tools;

  for (let step = 0; step < maxSteps; ++step) {
    const result = yield* integration.streamMessage({ apiKey, model, system, messages, tools });
    if (result.toolCalls.length === 0) {
      return;
    }
    for (const { toolName, input } of result.toolCalls) {
      yield { toolCall: { toolName, input } };
    }
    const toolResults = await executeToolCalls(tools, result.toolCalls);
    for (const { toolName, output } of toolResults) {
      yield { toolResult: { toolName, output } };
    }
    messages = [...messages, ...result.messages, ...integration.toToolResultMessages(toolResults)];
  }
};
