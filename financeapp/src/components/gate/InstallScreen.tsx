import { useEffect, useState } from 'react'
import { Copy, Ellipsis, Share, SquarePlus } from 'lucide-react'
import { LogoMark, LogoName } from '@/components/brand/Logo'
import Notice from '@/components/security/Notice'
import { copyText } from '@/lib/vault/files'
import { isRealSafari } from './ios-browser'

/**
 * iPhone e iPad: o app da Tela de Início guarda os dados separado do Safari.
 * Quem começasse no navegador não acharia nada depois de instalar.
 */
export default function InstallScreen({ onContinue }: { onContinue: () => void }) {
  const [safari, setSafari] = useState(true)
  const [address, setAddress] = useState('')
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const [risk, setRisk] = useState(false)
  useEffect(() => {
    setSafari(isRealSafari(navigator.userAgent))
    setAddress(window.location.origin)
  }, [])
  const copy = async () => setCopied(await copyText(address) ? 'yes' : 'no')

  return (
    <main className="gate-flow">
      <div className="gate-panel">
        <div className="gate-brand"><LogoMark size={40} /><LogoName className="text-lg" /></div>
        <div className="gate-form">
          <div className="gate-body">
            <div className="gate-heading">
              <h1>{safari ? 'Coloque o app na Tela de Início' : 'Abra no Safari para instalar'}</h1>
              <p className="sec-lead">
                {safari
                  ? 'Faça isso antes de começar. O app instalado guarda os dados em um lugar próprio, separado do Safari.'
                  : 'No iPhone, o MAXFinance é instalado pelo Safari. Copie o endereço, abra o Safari e cole lá.'}
              </p>
            </div>

            {safari ? (
              <ol className="gate-install">
                <li>
                  <span className="gate-tile" aria-hidden><Share size={22} /></span>
                  <div><strong>1. Toque em Compartilhar</strong><p>É o quadrado com a seta para cima. Se não aparecer, toque antes em <Ellipsis size={18} className="gate-inline-icon" role="img" aria-label="três pontinhos" /> na barra do Safari.</p></div>
                </li>
                <li>
                  <span className="gate-tile" aria-hidden><SquarePlus size={22} /></span>
                  <div><strong>2. Adicionar à Tela de Início</strong><p>Role a lista para baixo se não aparecer de primeira.</p></div>
                </li>
                <li>
                  <span className="gate-tile" aria-hidden><span className="sec-switch sec-switch-on" /></span>
                  <div><strong>3. Deixe &quot;Abrir como App&quot; ligado</strong><p>Depois toque em Adicionar.</p></div>
                </li>
                <li className="gate-install-end">
                  <LogoMark size={44} />
                  <div><strong>Pronto: abra pelo ícone</strong><p>Feche o Safari e toque no MAXFinance na Tela de Início. Só na primeira vez, abra com internet. Depois funciona sem.</p></div>
                </li>
              </ol>
            ) : (
              <p className="gate-address">{address}</p>
            )}
          </div>

          <div className="gate-actions">
            <button type="button" className={`${safari ? 'btn-ghost' : 'btn-primary'} sec-btn-icon sec-wide`} onClick={() => void copy()}><Copy size={16} aria-hidden />Copiar endereço</button>
            <p role="status" className="field-hint sec-center" hidden={!copied}>
              {copied === 'yes' ? 'Endereço copiado.' : `Não deu para copiar. O endereço é ${address}`}
            </p>
            {risk ? (
              <div className="sec-stack">
                <Notice kind="warning">
                  No navegador, o iPhone pode apagar os dados de sites que ficam sem uso. E, se você instalar o app depois, ele começa vazio. Faça cópias de segurança.
                </Notice>
                <button type="button" className="btn-ghost sec-wide" onClick={onContinue}>Entendi, usar no navegador</button>
              </div>
            ) : (
              <button type="button" className="gate-link" onClick={() => setRisk(true)}>Usar no navegador mesmo assim</button>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
