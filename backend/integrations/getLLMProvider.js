'use strict';

const anthropic = require('./anthropic');
const gemini = require('./gemini');
const openai = require('./openai');

const providers = [
  { name: 'OpenAI', apiKeyOption: 'openAIAPIKey', integration: openai },
  { name: 'Anthropic', apiKeyOption: 'anthropicAPIKey', integration: anthropic },
  { name: 'Gemini', apiKeyOption: 'googleGeminiAPIKey', integration: gemini }
];

/**
 * Get the integration, API key, and model for whichever LLM API key is set in `options`.
 */
module.exports = function getLLMProvider(options, defaultModels) {
  const configured = providers.filter(provider => options?.[provider.apiKeyOption]);
  if (configured.length > 1) {
    throw new Error(`Cannot set multiple LLM API keys, found ${configured.map(p => p.name).join(', ')}`);
  }
  if (configured.length === 0) {
    throw new Error('No LLM API key configured. Set one of anthropicAPIKey, googleGeminiAPIKey, or openAIAPIKey.');
  }

  const [{ name, apiKeyOption, integration }] = configured;
  return { integration, apiKey: options[apiKeyOption], model: options.model ?? defaultModels[name] };
};
