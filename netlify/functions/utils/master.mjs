import jwt from "jsonwebtoken";

export function validarMaster(req) {
  const h = req.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  try {
    const p = jwt.verify(token, process.env.MASTER_JWT_SECRET);
    return p.rol === "master";
  } catch {
    return false;
  }
}