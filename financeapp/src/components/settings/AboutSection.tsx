import { useEffect, useState } from 'react'
import { CircleCheck, CloudDownload, RefreshCw } from 'lucide-react'
import { LogoMark, LogoName } from '@/components/brand/Logo'
import { isNativeApp } from '@/lib/native'
import { applyUpdate, usePwa } from '@/lib/pwa'
import pkg from '../../../package.json'
import Section from './Section'

export default function AboutSection() {
  const { offlineReady, updateReady } = usePwa()
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNativeApp()), [])
  const ready = native || offlineReady
  return (
    <Section id="sobre" title="Sobre">
      <div className="flex items-center gap-3">
        <LogoMark size={44} />
        <div>
          <p><LogoName /></p>
          <p className="text-xs text-muted">Versão {pkg.version}</p>
        </div>
      </div>
      <div className="set-fact">
        {ready ? <CircleCheck size={18} aria-hidden className="text-positive" /> : <CloudDownload size={18} aria-hidden className="text-warning" />}
        <p><strong>{ready ? 'Pronto para usar sem internet' : 'Ainda guardando o app no aparelho'}</strong>{ready ? 'O app inteiro já está neste aparelho.' : 'Deixe o app aberto por alguns segundos com internet. Depois disso ele abre sem conexão.'}</p>
      </div>
      <div className="set-fact">
        <RefreshCw size={18} aria-hidden className="text-accent" />
        <p>
          <strong>{updateReady ? 'Há uma versão nova pronta' : 'Atualizações'}</strong>
          {native ? 'Instale a versão nova por cima desta. Seus dados não mudam.' : updateReady ? 'Atualizar leva um instante e não mexe nos seus dados.' : 'Quando você abre o app com internet, ele procura uma versão nova e avisa no topo da tela. Seus dados não mudam.'}
        </p>
      </div>
      {updateReady && !native && <button type="button" className="btn-primary w-full" onClick={applyUpdate}>Atualizar agora</button>}
    </Section>
  )
}
