import type {
  AXObjectModelDefinition,
  AXObjectModelRelationConcept,
  AXObjectName,
  QueryMap,
} from './types.js';

export type * from './types.js';

export const AXObjectElements: QueryMap<AXObjectName, Array<AXObjectModelRelationConcept>>;
export const AXObjectRoles: QueryMap<AXObjectName, Array<AXObjectModelRelationConcept>>;
export const AXObjects: QueryMap<AXObjectName, AXObjectModelDefinition>;
export const elementAXObjects: QueryMap<AXObjectModelRelationConcept, Array<AXObjectName>>;
