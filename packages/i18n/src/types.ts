/** Same keys as the source locale; leaf strings may differ, arrays keep their item type. */
export type TranslationShape<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly TranslationShape<U>[]
    : { readonly [K in keyof T]: TranslationShape<T[K]> };
