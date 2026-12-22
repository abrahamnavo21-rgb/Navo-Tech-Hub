// An error that is safe to show. The app translates the code for the user.
class AppError extends Error {
  constructor(status, code, info) { super(code); this.status = status; this.code = code; this.info = info; }
}
module.exports = { AppError };
