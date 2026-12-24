#!/usr/bin/env bash
# Instala o app em um Android virtual e usa como uma pessoa usaria. Chamado por .github/workflows/android-loja.yml.
#   testar.sh caminho/do/teste.apk pasta-do-resultado
# O ponto mais importante: os dados continuam lá depois de fechar, atualizar e reiniciar o aparelho.
set -euo pipefail
apk="$1"
saida="$2"
app=com.maxwellsantnew.maxfinance
aqui="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$saida"
# Até o Android 13, a proteção do app impede qualquer captura e não há como liberar: o roteiro é o mesmo, sem as fotos.
roteiro="$(mktemp -d)"
cp "$aqui"/*.yaml "$roteiro"
if [ "${API:-36}" -lt 34 ]; then sed -i '/^- takeScreenshot:/d' "$roteiro"/*.yaml; fi

ligar_espera() {
  timeout 240 adb wait-for-device
  timeout 240 adb shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done'
  # O sistema ainda termina de abrir por alguns segundos depois de avisar que ligou.
  timeout 120 adb shell 'until pm path android >/dev/null 2>&1 && dumpsys window 2>/dev/null | grep mCurrentFocus | grep -qv null; do sleep 1; done'
  adb shell 'input keyevent 82; wm dismiss-keyguard' || true
  # O computador do GitHub é lento para ligar: sem isto, um aviso de "o sistema não responde" cobre o app.
  adb shell 'settings put global hide_error_dialogs 1; am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS' > /dev/null || true
  adb shell 'settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0'
}
terminar() {
  codigo=$?
  # Com limite de tempo: sem aparelho, o adb espera para sempre.
  timeout 20 adb exec-out screencap -p > "$saida/ultima-tela.png" || true
  timeout 30 adb exec-out uiautomator dump /dev/tty > "$saida/ultima-tela.xml" 2>/dev/null || true
  timeout 20 adb logcat -d > "$saida/registro-do-sistema.txt" || true
  [ "$codigo" = 0 ] || tail -5 "$saida/emulador.txt" || true
  timeout 20 adb emu kill >/dev/null 2>&1 || true
  exit "$codigo"
}
trap terminar EXIT
passo() {
  echo "::group::$1"
  (cd "$saida" && timeout 480 maestro test --no-ansi --debug-output "$saida/depuracao-$1" --flatten-debug-output "$roteiro/$1.yaml")
  echo '::endgroup::'
}

emulator -list-avds | grep -qx teste || { echo '::error::O Android virtual não foi criado.'; exit 1; }
emulator -avd teste -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -camera-back none > "$saida/emulador.txt" 2>&1 &
ligar_espera

adb install "$apk"
adb shell monkey -p "$app" -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
# Com o app aberto, a captura de tela tem de sair bloqueada: é o que esconde os valores na lista de apps.
janela="$(adb shell dumpsys window windows | grep -A40 "$app/" || true)"
if grep -q SECURE <<< "$janela"; then
  echo 'Proteção de tela ligada.'
else
  echo '::warning::Não achei a proteção de tela (FLAG_SECURE) na janela do app.'
fi
# Só no Android virtual (14 ou mais novo): libera a captura para podermos ver as telas.
adb shell settings put secure disable_secure_windows 1 || true

passo 1-comecar
adb shell am force-stop "$app"
passo 2-reabrir

echo 'Atualizando por cima, sem desinstalar.'
adb install -r "$apk"
passo 3-abrir-com-pin

echo 'Reiniciando o aparelho.'
adb reboot
sleep 10
ligar_espera
passo 3-abrir-com-pin

adb logcat -d > "$saida/registro-do-sistema.txt"
if grep -A12 'FATAL EXCEPTION' "$saida/registro-do-sistema.txt" | grep -q "Process: $app"; then
  echo '::error::O app fechou sozinho durante o teste.'
  exit 1
fi
echo 'Tudo certo neste Android.'
