export function formatoTitulo(nombre) {
  return nombre
    .trim()
    .toLowerCase()
    .split(' ')
    .map(palabra => palabra.charAt(0).toUpperCase() + palabra.slice(1))
    .join(' ');
}