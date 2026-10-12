export function parsearFechaHora(fechaInicioStr) {
  const [fechaParte, horaParte] = fechaInicioStr.split('T');
  const [anio, mes, dia] = fechaParte.split('-').map(Number);
  const [hora, minuto] = horaParte.split(':').map(Number);
  return { anio, mes, dia, hora, minuto };
}

export function aMinutosAbsolutos({ anio, mes, dia, hora, minuto }) {
  const diasDesdeEpoca = Date.UTC(anio, mes - 1, dia) / 86400000;
  return diasDesdeEpoca * 1440 + hora * 60 + minuto;
}

export function minutosDesdeFechaColumna(fechaColumnaDate) {
  // El driver 'postgres' entrega esta columna como un objeto Date de JS, donde los
  // componentes UTC coinciden exactamente con la hora que guardamos con make_timestamp.
  // NO usar String()/parsing de texto aquí — es un Date real, no un string.
  const diasDesdeEpoca = Date.UTC(fechaColumnaDate.getUTCFullYear(), fechaColumnaDate.getUTCMonth(), fechaColumnaDate.getUTCDate()) / 86400000;
  return diasDesdeEpoca * 1440 + fechaColumnaDate.getUTCHours() * 60 + fechaColumnaDate.getUTCMinutes();
}

export function minutosDesdeTexto(fechaTexto) {
  return aMinutosAbsolutos(parsearFechaHora(fechaTexto));
}