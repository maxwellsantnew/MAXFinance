import { describe, expect, it } from 'vitest'
import { MAX_IMPORT_LINES, readStatement, type ReadOptions } from '../engine/importers'

const HEADER = 'Data;Descrição;Valor'
const read = (lines: string[], options?: ReadOptions) => readStatement([HEADER, ...lines].join('\n'), options)
const amounts = (...values: string[]) => read(values.map((v) => `05/12/2026;X;${v}`)).rows.map((r) => r.amount_cents)
const dates = (...values: string[]) => read(values.map((v) => `${v};X;-1,00`)).rows.map((r) => r.occurred_on)
const reasons = (lines: string[], options?: ReadOptions) => read(lines, options).unread.map((u) => [u.line, u.reason])

describe('linhas não lidas', () => {
  it('CSV: devolve número da linha, texto e motivo', () => {
    const file = read(['05/12/2026;PADARIA;-12,00', '', 'ontem;MERCADO;-5,00', '06/12/2026;FEIRA;dez reais', '07/12/2026;TARIFA;0,00', '08/12/2026;SEM VALOR', ';Total;-17,00'])
    expect(file.rows).toHaveLength(1)
    expect(file.unread).toEqual([
      { line: 4, text: 'ontem;MERCADO;-5,00', reason: 'Não entendi a data.' },
      { line: 5, text: '06/12/2026;FEIRA;dez reais', reason: 'Não entendi o valor.' },
      { line: 6, text: '07/12/2026;TARIFA;0,00', reason: 'O valor é zero.' },
      { line: 7, text: '08/12/2026;SEM VALOR', reason: 'Não encontrei o valor.' },
      { line: 8, text: ';Total;-17,00', reason: 'Não encontrei a data.' },
    ])
  })

  it('OFX: também conta o que ficou de fora', () => {
    const file = readStatement('<OFX>\n<STMTTRN>\n<DTPOSTED>20261205\n<TRNAMT>-10.00\n<MEMO>A\n</STMTTRN>\n<STMTTRN>\n<DTPOSTED>20261399\n<TRNAMT>-5.00\n<MEMO>B\n</STMTTRN>\n<STMTTRN>\n<DTPOSTED>20261206\n<TRNAMT>\n<MEMO>C\n</STMTTRN>\n</BANKTRANLIST></OFX>')
    expect(file.rows.map((r) => r.description)).toEqual(['A'])
    expect(file.unread.map((u) => [u.line, u.reason])).toEqual([[7, 'Não entendi a data.'], [12, 'Não encontrei o valor.']])
    expect(file.unread[0].text).toBe('<DTPOSTED>20261399 <TRNAMT>-5.00 <MEMO>B')
  })

  it('um arquivo em que nada foi lido mostra as linhas em vez de só um erro', () => {
    expect(read(['x;A;1,00'])).toMatchObject({ rows: [], unread: [{ line: 2 }] })
    expect(() => read([])).toThrow('Não encontrei lançamentos')
  })

  it('entrada e saída na mesma linha não é adivinhada', () => {
    const file = readStatement('Data;Histórico;Entrada;Saída\n05/12/2026;A;10,00;-\n05/12/2026;B;10,00;5,00')
    expect(file.rows.map((r) => r.amount_cents)).toEqual([1_000])
    expect(file.unread[0].reason).toBe('Tem entrada e saída na mesma linha.')
  })
})

describe('valores', () => {
  it('aceita os formatos dos bancos', () => {
    expect(amounts('1,234.56', '(12,50)', '1 234,56', '1\u00a0234,56', '1\u202f234,56', 'BRL 10,00', 'R$ -10,00', '-R$ 10,00', '(R$ 1.234,56)', '\u221245,90', '+7,00', '1.234.567,89', '1,234,567'))
      .toEqual([123_456, -1_250, 123_456, 123_456, 123_456, 1_000, -1_000, -1_000, -123_456, -4_590, 700, 123_456_789, 123_456_700])
  })

  it('recusa valor que se contradiz', () => {
    const bad = ['-10,00-', '(-10,00)', '-10,00 C', '12.34,56', '1.23.456', 'US$ 10,00', '10 50']
    expect(reasons(bad.map((v) => `05/12/2026;X;${v}`)).map(([, why]) => why)).toEqual(bad.map(() => 'Não entendi o valor.'))
  })

  it('valor cortado por vírgula sem aspas nunca entra errado', () => {
    const file = readStatement('date,title,amount\n2026-12-05,LOJA,-12,50\n2026-12-05,"LOJA, SP","-1,234.56"\n2026-12-06,B,-3.00,\n')
    expect(file.rows.map((r) => r.amount_cents)).toEqual([-123_456, -300])
    expect(file.unread).toEqual([{ line: 2, text: '2026-12-05,LOJA,-12,50', reason: 'Tem mais colunas do que o cabeçalho. O valor pode estar cortado.' }])
    // Cabeçalho com uma coluna sem nome no fim.
    expect(readStatement('date,title,amount,\n2026-12-05,LOJA,-12,50').rows).toEqual([])
  })

  it('a coluna inteira decide se "10.125" é dez reais ou dez mil', () => {
    expect(amounts('-10.125', '-3,50')).toEqual([-1_012_500, -350])
    expect(amounts('-10.125', '-3.50')).toEqual([-1_013, -350])
    expect(amounts('-10.125', '1234.500')).toEqual([-1_013, 123_450])
    expect(amounts('-10.125', '0.125')).toEqual([-1_013, 13])
    expect(amounts('-10,125', '1.234,50')).toEqual([-1_013, 123_450])
  })

  it('quando a coluna não decide, pergunta e não importa sem resposta', () => {
    const lines = ['05/12/2026;A;-10.125', '05/12/2026;B;-20']
    const file = read(lines)
    expect(file.rows.map((r) => r.description)).toEqual(['B'])
    expect(file.unread).toMatchObject([{ line: 2, reason: 'O valor pode ser lido de dois jeitos.' }])
    expect(file.ask).toEqual({ example: '10.125', options: [{ decimal: '.', cents: 1_013 }, { decimal: ',', cents: 1_012_500 }] })
    expect(read(lines, { decimal: ',' })).toMatchObject({ ask: null, unread: [], rows: [{ amount_cents: -1_012_500 }, {}] })
    expect(read(lines, { decimal: '.' }).rows[0].amount_cents).toBe(-1_013)
    // Coluna com os dois jeitos também não decide.
    expect(read([...lines, '05/12/2026;C;1,50', '05/12/2026;D;1.50']).ask).not.toBeNull()
  })
})

describe('datas', () => {
  it('aceita mês por extenso, hora e ano curto', () => {
    expect(dates('12 mai 2026', '12/mai/2026', '1 de março de 2026', '05-dez-26', '05/12/2026 14:32', '2026-12-05T10:00:00', '20261205', '5/2/26'))
      .toEqual(['2026-05-12', '2026-05-12', '2026-03-01', '2026-12-05', '2026-12-05', '2026-12-05', '2026-12-05', '2026-02-05'])
  })

  it('data sem ano usa as outras linhas, também na virada do ano', () => {
    expect(dates('30/04/2026', '01/05', '2 mai')).toEqual(['2026-04-30', '2026-05-01', '2026-05-02'])
    expect(dates('28/12', '03/01/2027')).toEqual(['2026-12-28', '2027-01-03'])
  })

  it('data sem ano usa o período escrito no arquivo ou o nome dele', () => {
    const text = (top: string, day: string) => `${top}\n${HEADER}\n${day};X;-1,00`
    expect(readStatement(text('Período: 01/05/2026 a 31/05/2026', '01/05')).rows[0].occurred_on).toBe('2026-05-01')
    expect(readStatement(text('Extrato', '28/12'), { name: 'fatura-2027-01.csv' }).rows[0].occurred_on).toBe('2026-12-28')
    expect(readStatement(text('Extrato de 2026', '01/05')).rows[0].occurred_on).toBe('2026-05-01')
    // Dezembro com só o ano escrito pode ser do ano anterior.
    expect(readStatement(text('Fatura de janeiro de 2027', '28/12')).unread[0].reason).toBe('A data está sem o ano.')
  })

  it('sem nenhum sinal do ano, a linha não é lida', () => {
    expect(reasons(['01/05;X;-1,00'])).toEqual([[2, 'A data está sem o ano.']])
    expect(reasons(['10/12/2026;X;-1,00', '01/06;X;-1,00'])).toEqual([[3, 'A data está sem o ano.']])
  })

  it('a coluna inteira decide entre dia/mês e mês/dia', () => {
    expect(dates('12/05/2026', '12/25/2026')).toEqual(['2026-12-05', '2026-12-25'])
    expect(dates('12/05/2026', '25/12/2026')).toEqual(['2026-05-12', '2026-12-25'])
    expect(dates('05/12/2026', '06/12/2026')).toEqual(['2026-12-05', '2026-12-06'])
    const mixed = read(['12/25/2026;A;-1,00', '25/12/2026;B;-1,00', '05/06/2026;C;-1,00', '2026-12-05;D;-1,00'])
    expect(mixed.rows.map((r) => r.description)).toEqual(['D'])
    expect(mixed.unread.map((u) => u.reason)).toEqual(Array(3).fill('O arquivo mistura dia/mês com mês/dia.'))
  })
})

describe('aspas e tamanho', () => {
  it('lê texto com quebra de linha entre aspas e mantém o número das linhas', () => {
    const file = readStatement('Data;Descrição;Valor\r\n05/12/2026;"LOJA\r\nCENTRO; ""SP""";-5,00\r\nruim;B;1,00')
    expect(file.rows).toMatchObject([{ description: 'LOJA CENTRO; "SP"', amount_cents: -500 }])
    expect(file.unread).toMatchObject([{ line: 4 }])
  })

  it('aspas esquecidas não engolem as outras linhas', () => {
    const file = read(['05/12/2026;"TV 32;-10,00', '06/12/2026;"B";-20,00', '07/12/2026;TV 32";-30,00', '08/12/2026;"LOJA "C" SP";-40,00', '09/12/2026;"D" ;"-50,00"'])
    expect(file.rows.map((r) => [r.description, r.amount_cents])).toEqual([['B', -2_000], ['TV 32', -3_000], ['LOJA C SP', -4_000], ['D', -5_000]])
    expect(file.unread).toEqual([{ line: 2, text: '05/12/2026;"TV 32;-10,00', reason: 'Tem aspas que não fecham.' }])
  })

  it('arquivo comprido é recusado inteiro, nunca cortado', () => {
    const lines = (n: number) => Array.from({ length: n }, () => '05/12/2026;X;-1,00')
    expect(read(lines(MAX_IMPORT_LINES - 1)).rows).toHaveLength(MAX_IMPORT_LINES - 1)
    expect(() => read(lines(MAX_IMPORT_LINES))).toThrow(/20\.001 linhas.*até 20\.000.*período menor/)
    expect(() => readStatement(`<OFX>${'<STMTTRN><DTPOSTED>20261205<TRNAMT>-1.00<MEMO>X</STMTTRN>'.repeat(MAX_IMPORT_LINES + 1)}</OFX>`)).toThrow(/20\.001 lançamentos/)
  })

  it('arquivo feito para travar termina logo', () => {
    const start = Date.now()
    for (const cell of ['"'.repeat(200_000), `"${' '.repeat(200_000)}x`, '1'.repeat(200_000), '('.repeat(200_000), '- '.repeat(100_000)]) read([`05/12/2026;${cell};${cell}`, `${cell};A;1,00`])
    read(Array.from({ length: 19_000 }, () => 'x;"aberta;1,00'))
    expect(Date.now() - start).toBeLessThan(3_000)
  })
})
