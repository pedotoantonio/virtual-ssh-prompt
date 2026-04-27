/**
 * AI Provider Factory
 */

import type { AIProvider, AIProviderType } from '../../types/ai.js';
import { OpenAIProvider } from './openai.js';
import { StubProvider } from './stub.js';

const providers: Map<AIProviderType, AIProvider> = new Map();

// Initialize providers lazily
function getOpenAIProvider(): AIProvider {
  if (!providers.has('openai')) {
    providers.set('openai', new OpenAIProvider());
  }
  return providers.get('openai')!;
}

function getStubProvider(): AIProvider {
  if (!providers.has('stub')) {
    providers.set('stub', new StubProvider());
  }
  return providers.get('stub')!;
}

/**
 * Get the configured AI provider
 * Falls back to stub if OpenAI is not available
 */
export function getAIProvider(): AIProvider {
  const configuredProvider = (process.env.AI_PROVIDER || 'openai') as AIProviderType;

  if (configuredProvider === 'openai') {
    const openai = getOpenAIProvider();
    if (openai.isAvailable()) {
      return openai;
    }
    console.warn('OpenAI provider configured but not available, falling back to stub');
  }

  return getStubProvider();
}

/**
 * Get a specific provider by name
 */
export function getProviderByName(name: AIProviderType): AIProvider {
  switch (name) {
    case 'openai':
      return getOpenAIProvider();
    case 'stub':
      return getStubProvider();
    default:
      return getStubProvider();
  }
}

/**
 * Check which providers are available
 */
export function getAvailableProviders(): { name: AIProviderType; available: boolean }[] {
  return [
    { name: 'openai', available: getOpenAIProvider().isAvailable() },
    { name: 'stub', available: true },
  ];
}

export { OpenAIProvider } from './openai.js';
export { StubProvider } from './stub.js';
