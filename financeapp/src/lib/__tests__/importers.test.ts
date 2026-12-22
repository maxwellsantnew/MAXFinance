import { describe, expect, it } from 'vitest'
import { AppError } from '../errors'
import { decodeStatement, guessCategory, parseStatement } from '../engine/importers'

const short = (text: string) => parseStatement(text).map((r) => [r.occurred_on, r.amount_cents, r.description])
const bytes = (text: string) => Uint8Array.from([...text].map((c) => c.charCodeAt(0)))

describe('formatos de extrato', () => {
  it('OFX em XML, com vírgula decimal e NAME no lugar do MEMO', () => {
    const xml = `<?xml version="1.0"?><OFX><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261205</DTPOSTED><TRNAMT>-1234,56</TRNAMT><FITID>1</FITID><NAME>Padaria &amp; Cia</NAME></STMTTRN>
      <STMTTRN><DTPOSTED>20261206</DTPOSTED><TRNAMT>10.5</TRNAMT><FITID>2</FITID><MEMO>Rendimento</MEMO></STMTTRN></BANKTRANLIST></OFX>`
    expect(short(xml)).toEqual([['2026-12-05', -123_456, 'Padaria & Cia'], ['2026-12-06', 1_050, 'Rendimento']])
  })

  it('CSV com data compacta e letra de débito ou crédito em outra coluna', () => {
    expect(short('"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"\n"1";"20261205";"9";"COMPRA";"45.90";"D"\n"1";"20261206";"9";"PIX";"1000.00";"C"'))
      .toEqual([['2026-12-05', -4_590, 'COMPRA'], ['2026-12-06', 100_000, 'PIX']])
  })

  it('CSV de cartão com coluna em dólar usa a coluna em reais', () => {
    expect(short('Data de compra;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\n05/12/2026;LOJA;Única;10.00;5.50;55.00'))
      .toEqual([['2026-12-05', 5_500, 'LOJA']])
  })

  it('CSV com entrada e saída separadas e título junto da descrição', () => {
    expect(short('Extrato\nPeríodo: dezembro\nData Lançamento,Título,Descrição,Entrada(R$),Saída(R$)\n05/12/2026,Pix enviado,Maria,0.00,30.00\n06/12/2026,Pix recebido,Pix recebido de Ana,50.00,0.00'))
      .toEqual([['2026-12-05', -3_000, 'Pix enviado Maria'], ['2026-12-06', 5_000, 'Pix recebido de Ana']])
  })

  it('valor com letra ou sinal no fim, e ponto como milhar', () => {
    expect(short('Data;Histórico;Valor\n05/12/2026;A;1.234,56 D\n05/12/2026;B;10,00 C\n05/12/2026;C;7,00-\n05/12/2026;D;1.234'))
      .toEqual([['2026-12-05', -123_456, 'A'], ['2026-12-05', 1_000, 'B'], ['2026-12-05', -700, 'C'], ['2026-12-05', 123_400, 'D']])
  })

  it('texto em UTF-16 do Excel', () => {
    const text = 'Data;Descrição;Valor\n05/12/2026;Pão;-5,00'
    const data = new Uint8Array([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])])
    expect(short(decodeStatement(data))).toEqual([['2026-12-05', -500, 'Pão']])
  })

  it('PDF e planilha do Excel explicam o que baixar', () => {
    expect(() => decodeStatement(bytes('%PDF-1.7'))).toThrow(/PDF/)
    expect(() => decodeStatement(bytes('PK\u0003\u0004'))).toThrow(AppError)
  })

  it('não confunde pedaço de palavra com categoria', () => {
    expect(guessCategory('Imposto sobre recurso', false)).toBe('outros')
    expect(guessCategory('POSTO SHELL', false)).toBe('transporte')
    expect(guessCategory('CLARO CELULAR', false)).toBe('moradia')
  })
})
