export function limpiarTelefono(telefono) {
  if (!telefono) return '';
  return String(telefono).replace(/[^\d]/g, ''); // deja solo dígitos
}

export function telefonoValido(telefono) {
  if (!telefono) return true; // es opcional, vacío está bien
  const soloDigitos = limpiarTelefono(telefono);
  return soloDigitos.length >= 7 && soloDigitos.length <= 15;
}