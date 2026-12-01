export type ARIAPropertyDefinitionTuple = [ARIAProperty, ARIAPropertyDefinition];
export type ARIAPropertyDefinitions = Array<ARIAPropertyDefinitionTuple>;

export type DOMDefinition = {
  reserved: boolean,
};
export type DOMDefinitionTuple = [TAriaQueryHTMLElement, DOMDefinition];
export type DOMDefinitions = Array<DOMDefinitionTuple>;

/**
 * A `Map`-like collection. Unlike a `Map`, `entries`, `keys` and `values`
 * return arrays, and object keys are looked up by value.
 */
export interface QueryMap<K, V> {
  entries(): Array<[K, V]>;
  forEach(fn: (value: V, key: K, entries: Array<[K, V]>) => void, thisArg?: any): void;
  get(key: K): V | undefined;
  has(key: K): boolean;
  keys(): Array<K>;
  values(): Array<V>;
  [Symbol.iterator](): Iterator<[K, V]>;
}
