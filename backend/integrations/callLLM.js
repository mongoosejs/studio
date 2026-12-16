'use strict';

const executeToolCalls = require('./executeToolCalls');
const getLLMProvider = require('./getLLMProvider');

const maxSteps = 10;
const defaultModels = {
  OpenAI: 'gpt-4o-mini',
  Anthropic: 'claude-haiku-4-5-20251001',
  Gemini: 'gemini-2.5-flash'
};

/**
 * Get a response from the LLM, executing any tool calls until the model is done.
 * Returns the text of the final response and the tool calls from all steps.
 */
module.exports = async function callLLM(messages, system, options) {
  const { integration, apiKey, model } = getLLMProvider(options, defaultModels);
  const tools = options.tools;

  const allToolCalls = [];
  let text = '';
  for (let step = 0; step < maxSteps; ++step) {
    const result = await integration.createMessage({ apiKey, model, system, messages, tools });
    text = result.text;
    if (result.toolCalls.length === 0) {
      break;
    }
    allToolCalls.push(...result.toolCalls);
    const toolResults = await executeToolCalls(tools, result.toolCalls);
    messages = [...messages, ...result.messages, ...integration.toToolResultMessages(toolResults)];
  }

  return { text, toolCalls: allToolCalls };
};
