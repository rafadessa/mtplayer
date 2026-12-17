// As TVs de 2017 e 2018 usam Chromium anterior ao 63, que não tem
// Promise.prototype.finally. O React e o hls.js usam esse recurso em alguns caminhos.
if (typeof Promise.prototype.finally !== 'function') {
  Object.defineProperty(Promise.prototype, 'finally', {
    configurable: true,
    writable: true,
    value(this: Promise<unknown>, onFinally?: (() => void) | null) {
      return this.then(
        (value: unknown) =>
          Promise.resolve(typeof onFinally === 'function' ? onFinally() : undefined).then(() => value),
        (reason: unknown) =>
          Promise.resolve(typeof onFinally === 'function' ? onFinally() : undefined).then(() => {
            throw reason;
          }),
      );
    },
  });
}
