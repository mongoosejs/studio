'use strict';

/**
 * Execute tool calls in parallel. Errors become the tool's output so the model can see what went wrong and retry.
 * `output` is the raw result, `content` is the result serialized for the model.
 */
module.exports = function executeToolCalls(tools, toolCalls) {
  return Promise.all(toolCalls.map(async({ toolCallId, toolName, input }) => {
    try {
      if (!Object.hasOwn(tools, toolName)) {
        throw new Error(`Tool ${toolName} not found`);
      }
      if (input == null) {
        throw new Error('Tool input is not valid JSON');
      }
      const output = await tools[toolName].execute(input);
      return { toolCallId, toolName, output, content: JSON.stringify(output) };
    } catch (err) {
      const output = { error: err.message };
      return { toolCallId, toolName, output, content: JSON.stringify(output) };
    }
  }));
};
