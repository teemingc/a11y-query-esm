/** @import { AXObjectModelRelationConcept, AXObjectName } from '../types.js' */
import AXObjects from '../AXObjectsMap.js';

/**
 * Lists, for each AXObject, the concepts it relates to in the given module
 * @param {'HTML' | 'ARIA'} module
 */
export function related_concepts(module) {
  /** @type {Array<[AXObjectName, AXObjectModelRelationConcept[]]>} */
  const result = [];

  for (const [name, def] of AXObjects.entries()) {
    if (!Array.isArray(def.relatedConcepts)) continue;

    for (const relation of def.relatedConcepts) {
      if (relation.module !== module || !relation.concept) continue;

      let entry = result.find(([key]) => key === name);
      if (!entry) {
        result.push((entry = [name, []]));
      }

      entry[1].push(relation.concept);
    }
  }

  return result;
}
