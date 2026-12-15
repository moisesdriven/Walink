'use strict';
// Uso: npm run hash-password -- "MiClaveSegura"
const { hashPassword } = require('../src/auth');

const pwd = process.argv[2];
if (!pwd || pwd.length < 10) {
  console.error('Escribe una contraseña de al menos 10 caracteres: npm run hash-password -- "MiClaveSegura"');
  process.exit(1);
}
console.log(hashPassword(pwd));
