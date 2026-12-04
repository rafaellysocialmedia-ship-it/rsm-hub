/**
 * Pix "copia e cola" (BR Code estático com valor), pelo padrão EMV do Banco Central.
 * Funciona com qualquer banco: a chave é a da RSM, e o identificador (txid) mostra
 * no extrato de qual cobrança veio o pagamento.
 */
export type PixKeyType = "cpf" | "cnpj" | "email" | "phone" | "random";

export const PIX_KEY_TYPES: { value: PixKeyType; label: string; placeholder: string }[] = [
  { value: "cnpj", label: "CNPJ", placeholder: "00.000.000/0001-00" },
  { value: "cpf", label: "CPF", placeholder: "000.000.000-00" },
  { value: "email", label: "E-mail", placeholder: "financeiro@empresa.com.br" },
  { value: "phone", label: "Celular", placeholder: "(88) 9 0000-0000" },
  { value: "random", label: "Chave aleatória", placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
];

/** Chave no formato que o Pix espera (só dígitos, +55, minúsculas...). */
export function normalizePixKey(key: string, type: PixKeyType): string {
  const k = key.trim();
  if (type === "cpf" || type === "cnpj") return k.replace(/\D/g, "");
  if (type === "email") return k.toLowerCase();
  if (type === "phone") {
    const digits = k.replace(/\D/g, "");
    return digits.startsWith("55") && digits.length >= 12 ? `+${digits}` : `+55${digits}`;
  }
  return k.toLowerCase();
}

export function pixKeyProblem(key: string, type: PixKeyType): string | null {
  const k = normalizePixKey(key, type);
  if (!key.trim()) return "Informe a chave Pix";
  if (type === "cpf" && k.length !== 11) return "CPF precisa ter 11 dígitos";
  if (type === "cnpj" && k.length !== 14) return "CNPJ precisa ter 14 dígitos";
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)) return "E-mail inválido";
  if (type === "phone" && !/^\+55\d{10,11}$/.test(k)) return "Celular com DDD, ex.: (88) 9 0000-0000";
  if (type === "random" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k))
    return "A chave aleatória tem o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";
  return null;
}

/** Sem acento e só caracteres aceitos no nome/cidade do recebedor. */
function plain(text: string, max: number) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .-]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, max);
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no campo 63. */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function pixPayload(opts: {
  key: string;
  keyType: PixKeyType;
  name: string;
  city: string;
  amount: number;
  txid?: string | null;
  description?: string;
}): string {
  const key = normalizePixKey(opts.key, opts.keyType);
  const txid = (opts.txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const info = opts.description ? field("02", plain(opts.description, 40)) : "";
  const account = field("26", field("00", "br.gov.bcb.pix") + field("01", key) + info);
  const body =
    field("00", "01") +
    account +
    field("52", "0000") +
    field("53", "986") +
    (opts.amount > 0 ? field("54", opts.amount.toFixed(2)) : "") +
    field("58", "BR") +
    field("59", plain(opts.name, 25) || "RSM MARKETING") +
    field("60", plain(opts.city, 15) || "FORTALEZA") +
    field("62", field("05", txid)) +
    "6304";
  return body + crc16(body);
}
