/** @import { AXObjectModelRelationConcept, AXObjectModelRelationConceptAttribute, AXObjectName } from './types.js' */
import AXObjects from './AXObjectsMap.js';
import { create_map } from './util/create_map.js';

/** @type {Array<[AXObjectModelRelationConcept, AXObjectName[]]>} */
const elementAXObjects = [];

for (const [name, def] of AXObjects.entries()) {
  if (!Array.isArray(def.relatedConcepts)) continue;

  for (const relation of def.relatedConcepts) {
    const concept = relation.concept;
    if (relation.module !== 'HTML' || concept == null) continue;

    const json = JSON.stringify(concept);
    const index = elementAXObjects.findIndex(([key]) => JSON.stringify(key) === json);
    const names = index === -1 ? [] : elementAXObjects[index][1];

    if (!names.includes(name)) {
      names.push(name);
    }

    if (index === -1) {
      elementAXObjects.push([concept, names]);
    } else {
      elementAXObjects[index] = [concept, names];
    }
  }
}

/**
 * Whether two optional attribute lists are both absent, or have the same names and values in the same order
 * @param {AXObjectModelRelationConceptAttribute[] | undefined} a
 * @param {AXObjectModelRelationConceptAttribute[] | undefined} b
 */
function attributes_equal(a, b) {
  if (a === undefined || b === undefined) return a === b;

  return (
    a.length === b.length &&
    a.every((attribute, i) => attribute.name === b[i].name && attribute.value === b[i].value)
  );
}

export default create_map(
  elementAXObjects,
  (a, b) => a.name === b.name && attributes_equal(a.attributes, b.attributes),
);
