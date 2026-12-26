export type Complete<T> = { [K in keyof Required<T>]: T[K] };
