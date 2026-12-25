declare function require(path: string): any;
declare module '*.png';

declare module 'react-dom' {
  export function flushSync(fn: () => void): void;
}
