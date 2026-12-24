import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ChevronRight, FileDown, FileSpreadsheet, ScrollText, ShieldCheck, type LucideIcon } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import ExportCsv from './ExportCsv'
import Section from './Section'

function RowBody({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <>
      <Icon size={20} aria-hidden className="flex-shrink-0 text-accent" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted">{text}</span>
      </span>
      <ChevronRight size={18} aria-hidden className="flex-shrink-0 text-muted" />
    </>
  )
}

export default function DataSection() {
  const [exporting, setExporting] = useState(false)
  const close = useCallback(() => setExporting(false), [])
  return (
    <Section id="dados" title="Seus dados" intro="Tudo o que você registra fica só neste aparelho. Ninguém mais recebe.">
      <ul className="set-rows">
        <li><Link href="/importar" className="set-row"><RowBody icon={FileDown} title="Importar extrato" text="Traga os lançamentos do banco em um arquivo OFX ou CSV" /></Link></li>
        <li><button type="button" className="set-row" onClick={() => setExporting(true)}><RowBody icon={FileSpreadsheet} title="Exportar planilha" text="Todos os lançamentos em CSV, sem proteção" /></button></li>
        <li><Link href="/privacidade" className="set-row"><RowBody icon={ShieldCheck} title="Política de Privacidade" text="O que acontece com seus dados" /></Link></li>
        <li><Link href="/termos" className="set-row"><RowBody icon={ScrollText} title="Termos de Uso" text="As regras de uso do app" /></Link></li>
      </ul>
      <Modal open={exporting} onClose={close} title="Exportar planilha"><ExportCsv onClose={close} /></Modal>
    </Section>
  )
}
