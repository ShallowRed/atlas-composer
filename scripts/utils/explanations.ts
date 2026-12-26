import type { AtlasExplanations } from '#types'
import { validateExplanationsSchema } from '#scripts/utils/schema-validator'

// The errors of an explanations file: its schema, then the codes that its atlas does not have
export async function listExplanationErrors(file: unknown, atlasCodes: readonly string[]): Promise<string[]> {
  const schemaErrors = await validateExplanationsSchema(file)
  if (schemaErrors.length > 0) {
    return schemaErrors
  }
  return (file as AtlasExplanations).explanations.flatMap(({ territories }) => territories ?? []).filter(code => !atlasCodes.includes(code)).map(code => `The atlas has no territory ${code}`)
}
