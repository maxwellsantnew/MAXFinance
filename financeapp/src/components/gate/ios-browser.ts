/** No iPhone, só o Safari de verdade é o caminho garantido para "Adicionar à Tela de Início". */
export function isRealSafari(userAgent: string): boolean {
  // Navegador dentro de outro app (Instagram, WhatsApp…) não se identifica com "Version/… Safari/…".
  return /Version\/[\d.]+.*Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|Instagram|FBA[NV]|Line\//.test(userAgent)
}
