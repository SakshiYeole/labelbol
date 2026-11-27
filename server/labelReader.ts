/**
 * Server-side pesticide bottle label reader using the Gemini Interactions API.
 * Use cases: Sends a farmer's bottle label photo to gemini-4-hydrogen with
 * store=false and a strict structured JSON schema (response_format) to transcribe
 * ONLY the printed composition text, active ingredients with strength percent,
 * and formulation code—never inferring or filling gaps from brand-name memory.
 */

import { Type } from '@google/genai';
import type { LabelReading } from '../src/shared/types.ts';
import type { AppConfig } from './config.ts';
import { getInteractionsClient } from './geminiClient.ts';
import { logFunctionCall, logGeminiCall } from './logger.ts';

const LABEL_SYSTEM_INSTRUCTION = [
  'You transcribe printed pesticide bottle or packet labels for agricultural safety verification.',
  'CRITICAL SAFETY RULES:',
  '1. Read ONLY text that is visibly printed on the label in the supplied image.',
  '2. NEVER guess, infer, complete, or fill in active ingredients, percentages, or formulation codes from memory of a brand name, company logo, or bottle shape.',
  '3. Set is_pesticide_label=false if the image does not show a pesticide container or packet label.',
  '4. Set is_readable=true ONLY when the printed active ingredient name(s), numeric strength percentage(s), and formulation code (such as SC, SL, EC, WP, WG, SP, GR, CG, SG, FS, WS, OD, ZC, EW, SE, CS) are all clearly legible in the image.',
  '5. In composition_text, copy the exact printed active-ingredient / composition line(s) verbatim as printed on the bottle (including ingredient names, numbers, % signs, w/w or w/v if printed, and formulation code). Do not paraphrase or invent text. If unreadable, return an empty string "".',
  '6. In active_ingredients, list each active ingredient printed in composition_text with its English chemical name (without percentage or formulation code) and numeric strength_percent (for example, "Buprofezin 25% SC" -> name: "Buprofezin", strength_percent: 25, formulation_code: "SC"). For combination products, list every active ingredient printed.',
  '7. In formulation_code, return ONLY the uppercase formulation code printed on the label (e.g. "SC", "SL", "EC", "SP", "WG", "WP", "GR", "CG"), or "" if not legible.',
].join('\n');

const LABEL_USER_PROMPT =
  'Read the printed composition / active-ingredient text, active ingredients with numeric strength percentages, and formulation code strictly as printed on this label image.';

const LABEL_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    is_pesticide_label: {
      type: Type.BOOLEAN,
      description: 'True only if the photo shows a pesticide container or packet label.',
    },
    is_readable: {
      type: Type.BOOLEAN,
      description:
        'True only if the active ingredient name(s), strength percentage(s), and formulation code are all clearly legible.',
    },
    composition_text: {
      type: Type.STRING,
      description:
        'Exact verbatim transcription of the printed composition / active-ingredient line(s) visible on the label, or empty string if unreadable.',
    },
    active_ingredients: {
      type: Type.ARRAY,
      description: 'Active ingredients explicitly printed in composition_text.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description:
              'English active ingredient chemical name as printed, excluding percentage and formulation code.',
          },
          strength_percent: {
            type: Type.NUMBER,
            description: 'Numeric percentage strength printed for this active ingredient.',
          },
        },
        required: ['name', 'strength_percent'],
      },
    },
    formulation_code: {
      type: Type.STRING,
      description:
        'Uppercase formulation code printed on the label (e.g. SC, SL, EC, WP, WG, SP, GR, CG), or empty string if unreadable.',
    },
  },
  required: [
    'is_pesticide_label',
    'is_readable',
    'composition_text',
    'active_ingredients',
    'formulation_code',
  ],
};

/**
 * Extracts the structured JSON string from the final model_output step of an Interaction.
 */
function extractStructuredJsonString(interaction: {
  output_text?: string | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  const steps = interaction.steps ?? [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const textPart = step.content.find(
        (part) => part.type === 'text' && typeof part.text === 'string',
      );
      if (textPart?.text) {
        return textPart.text.trim();
      }
    }
  }
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  throw new Error('Gemini label interaction returned no structured text output.');
}

/**
 * Validates and normalizes the parsed structured JSON object against LabelReading.
 */
function normalizeParsedLabelReading(raw: unknown): LabelReading {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Structured label response was not a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  const rawIngredients = Array.isArray(obj.active_ingredients)
    ? obj.active_ingredients
    : [];

  const activeIngredients = rawIngredients
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: typeof item.name === 'string' ? item.name.trim() : '',
      strength_percent:
        typeof item.strength_percent === 'number' && Number.isFinite(item.strength_percent)
          ? item.strength_percent
          : 0,
    }))
    .filter((item) => item.name.length > 0 && item.strength_percent > 0);

  return {
    is_pesticide_label: Boolean(obj.is_pesticide_label),
    is_readable: Boolean(obj.is_readable),
    composition_text:
      typeof obj.composition_text === 'string' ? obj.composition_text.trim() : '',
    active_ingredients: activeIngredients,
    formulation_code:
      typeof obj.formulation_code === 'string'
        ? obj.formulation_code.trim().toUpperCase()
        : '',
  };
}

/**
 * Reads a pesticide label image via gemini-4-hydrogen (Interactions API, store=false,
 * structured output). Never sets temperature, top_p, top_k, thinking_budget, or minimal thinking.
 */
export async function readLabelFromImage(params: {
  config: AppConfig;
  imageBase64: string;
  mimeType: string;
}): Promise<LabelReading> {
  const { config, imageBase64, mimeType } = params;
  logFunctionCall('readLabelFromImage', {
    model: config.labelModel,
    mimeType,
    imageBase64,
  });

  const ai = getInteractionsClient(config);

  const inputPayload = [
    {
      type: 'image' as const,
      data: imageBase64,
      mime_type: mimeType,
    },
    {
      type: 'text' as const,
      text: LABEL_USER_PROMPT,
    },
  ];

  const requestConfigLog = {
    store: false,
    system_instruction: LABEL_SYSTEM_INSTRUCTION,
    response_format: 'LabelReadingSchema(Type.OBJECT)',
  };

  try {
    const interaction = await ai.interactions.create({
      model: config.labelModel,
      store: false,
      system_instruction: LABEL_SYSTEM_INSTRUCTION,
      input: inputPayload,
      response_format: LABEL_RESPONSE_SCHEMA,
    });

    const jsonString = extractStructuredJsonString(interaction);
    const parsed = JSON.parse(jsonString) as unknown;
    const normalized = normalizeParsedLabelReading(parsed);

    logGeminiCall({
      operation: 'readLabelFromImage',
      model: config.labelModel,
      prompt: inputPayload,
      config: requestConfigLog,
      output: normalized,
    });

    return normalized;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logGeminiCall({
      operation: 'readLabelFromImage',
      model: config.labelModel,
      prompt: inputPayload,
      config: requestConfigLog,
      error: message,
    });
    throw err;
  }
}
