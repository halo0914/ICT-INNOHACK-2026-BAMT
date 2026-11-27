function bamtSchemaMatches(value, schema) {
  if (schema.anyOf) return schema.anyOf.some(option => bamtSchemaMatches(value, option));
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (Object.hasOwn(schema, 'const') && value !== schema.const) return false;
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (schema.type && !types.includes(type) && !(types.includes('integer') && Number.isInteger(value))) return false;
  if (type === 'array') {
    return value.length >= (schema.minItems ?? 0) && value.length <= (schema.maxItems ?? 120)
      && (!schema.items || value.every(item => bamtSchemaMatches(item, schema.items)));
  }
  if (type === 'object') {
    const properties = schema.properties ?? {};
    return (schema.required ?? []).every(key => Object.hasOwn(value, key)) && Object.entries(value).every(([key, item]) =>
      Object.hasOwn(properties, key) ? bamtSchemaMatches(item, properties[key]) : schema.additionalProperties !== false);
  }
  if (type === 'number') return Number.isFinite(value) && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
  if (type === 'string') return value.length >= (schema.minLength ?? 0) && value.length <= (schema.maxLength ?? 500)
    && (!schema.pattern || new RegExp(schema.pattern, 'u').test(value));
  return true;
}

function bamtContainsPersonalData(text) {
  return /@|(?<!\d)0(?:10|11|16|17|18|19|2|[3-6]\d)[ .-]?\d{3,4}[ .-]?\d{4}(?!\d)|\d{6}\s*-\s*[1-8]\d{6}|(?:이름|성함|실명)\s*(?:은|는|:|이)?\s*[가-힣]{2,4}(?:입니다|이에요|예요|이고|[,.\s]|$)|[가-힣]+(?:구|시|군)\s+[가-힣\d]+(?:동|로|길)\s*\d|[가-힣]+(?:대로|번길|로|길)\s+\d{1,5}(?!\d)|\d{2,4}\s*동\s*\d{2,4}\s*호|\b\d{9,}\b/u.test(text);
}

export async function bamtModelJson({text, env, consent, schema, name, instructions, context, fetchModel}) {
  const local = modelStatus => ({ provider: 'local', modelStatus });
  if (!text.trim()) return local('not_needed');
  const key = env.BAMT_AI_API_KEY || env.OPENAI_API_KEY;
  if (!key) return local('unconfigured');
  if (!consent) return local('consent_required');
  if (bamtContainsPersonalData(text.normalize('NFKC'))) return local('privacy_blocked');
  try {
    const response = await (fetchModel ?? env.BAMT_FETCH_MODEL ?? fetch)('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.BAMT_AI_MODEL || 'gpt-5-mini',
        store: false,
        instructions,
        input: JSON.stringify({ text, ...(context && { context }) }),
        text: { format: { type: 'json_schema', name, strict: true, schema } },
        max_output_tokens: 2400,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return local('failed');
    const payload = await response.json();
    if (payload.status && payload.status !== 'completed') return local('failed');
    const output = payload.output?.flatMap(item => item.type === 'reasoning' ? [] : item.content ?? []) ?? [];
    if (output.some(item => item.type === 'refusal')) return local('failed');
    const json = JSON.parse(output.filter(item => item.type === 'output_text').map(item => item.text).join(''));
    if (!bamtSchemaMatches(json, schema)) return local('failed');
    return { provider: 'openai', modelStatus: 'success', value: json };
  } catch {
    return local('failed');
  }
}
