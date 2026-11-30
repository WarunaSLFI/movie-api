// Hand-written logger from Week 2. Off by default because Morgan does the
// same job; `npm run start:simple-logger` switches it on in app.js.
export default function simpleLogger(req, res, next) {
  console.log(req.method, req.originalUrl);
  next();
}
