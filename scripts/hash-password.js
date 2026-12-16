'use strict';
// Uso en el servidor: docker run --rm walink:latest node scripts/hash-password.js "MiClaveSegura"
// Uso local: npm run hash-password -- "MiClaveSegura"
const { hashPassword } = require('../src/auth');

const pwd = process.argv[2];
if (!pwd || pwd.length < 10) {
  console.error("La contraseña debe tener al menos 10 caracteres.");
  process.exit(1);
}
console.log(hashPassword(pwd));
