export class QuotaRouterError extends Error {
    code;
    constructor(code, message, options) {
        super(message, options);
        this.code = code;
        this.name = 'QuotaRouterError';
    }
}
//# sourceMappingURL=errors.js.map