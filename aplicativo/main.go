// Panthera Papiro para Windows: abre arquivos .papiro com dois cliques.
//
// O leitor vai dentro do programa. Ao abrir uma apostila, ele grava uma página
// temporária com ela e mostra em uma janela do Edge ou do Chrome sem barra de endereço.
// Não abre porta de rede e não pede administrador.
package main

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed leitor.html
var leitor []byte

//go:embed icone.ico
var icone []byte

const (
	titulo  = "Panthera Papiro"
	tipo    = "PantheraPapiro.Apostila"
	mime    = "application/vnd.panthera.papiro+zip"
	maximo  = 300 << 20
	classes = `Software\Classes\`
	remocao = `Software\Microsoft\Windows\CurrentVersion\Uninstall\PantheraPapiro`
	hkcu    = uintptr(0x80000001)
	ajuda   = "Desinstalar: Configurações do Windows, Aplicativos, Panthera Papiro."
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	advapi32 = syscall.NewLazyDLL("advapi32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
)

func u16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func caixa(texto string, estilo uintptr) uintptr {
	r, _, _ := user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(u16(texto))), uintptr(unsafe.Pointer(u16(titulo))), estilo|0x10000)
	return r
}

func gravarRegistro(chave, nome, valor string) error {
	dados, err := syscall.UTF16FromString(valor)
	if err != nil {
		return err
	}
	var n *uint16
	if nome != "" {
		n = u16(nome)
	}
	r, _, _ := advapi32.NewProc("RegSetKeyValueW").Call(hkcu, uintptr(unsafe.Pointer(u16(chave))), uintptr(unsafe.Pointer(n)), 1,
		uintptr(unsafe.Pointer(&dados[0])), uintptr(len(dados)*2))
	if r != 0 {
		return fmt.Errorf("registro do Windows: %w", syscall.Errno(r))
	}
	return nil
}

func apagarRegistro(chave string) {
	advapi32.NewProc("RegDeleteTreeW").Call(hkcu, uintptr(unsafe.Pointer(u16(chave))))
}

// Avisa o Explorador de Arquivos que os tipos de arquivo mudaram.
func avisarExplorador() { shell32.NewProc("SHChangeNotify").Call(0x08000000, 0, 0, 0) }

func pastaDoPrograma() (string, error) {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		return "", errors.New("pasta de aplicativos do usuário não encontrada")
	}
	return filepath.Join(base, "Programs", "PantheraPapiro"), nil
}

func instalar() error {
	pasta, err := pastaDoPrograma()
	if err != nil {
		return err
	}
	if err = os.MkdirAll(pasta, 0o755); err != nil {
		return err
	}
	atual, err := os.Executable()
	if err != nil {
		return err
	}
	programa := filepath.Join(pasta, "PantheraPapiro.exe")
	if !strings.EqualFold(atual, programa) {
		conteudo, err := os.ReadFile(atual)
		if err != nil {
			return err
		}
		if err = os.WriteFile(programa, conteudo, 0o755); err != nil {
			return err
		}
	}
	desenho := filepath.Join(pasta, "papiro.ico")
	if err = os.WriteFile(desenho, icone, 0o644); err != nil {
		return err
	}
	for _, v := range [][3]string{
		{classes + tipo, "", "Apostila Panthera Papiro"},
		{classes + tipo + `\DefaultIcon`, "", `"` + desenho + `"`},
		{classes + tipo + `\shell\open`, "FriendlyAppName", titulo},
		{classes + tipo + `\shell\open\command`, "", `"` + programa + `" "%1"`},
		{classes + ".papiro", "", tipo},
		{classes + ".papiro", "Content Type", mime},
		{classes + `.papiro\OpenWithProgids`, tipo, ""},
		{remocao, "DisplayName", titulo},
		{remocao, "DisplayIcon", desenho},
		{remocao, "Publisher", "Mariana BS"},
		{remocao, "InstallLocation", pasta},
		{remocao, "UninstallString", `"` + programa + `" --remover`},
	} {
		if err = gravarRegistro(v[0], v[1], v[2]); err != nil {
			return err
		}
	}
	avisarExplorador()
	return nil
}

func remover() error {
	pasta, err := pastaDoPrograma()
	if err != nil {
		return err
	}
	apagarRegistro(classes + ".papiro")
	apagarRegistro(classes + tipo)
	apagarRegistro(remocao)
	avisarExplorador()
	os.RemoveAll(pastaTemporaria())
	os.Remove(filepath.Join(pasta, "papiro.ico"))
	// O Windows não apaga um programa em uso: um cmd escondido termina o serviço logo depois.
	cmd := exec.Command("cmd.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true,
		CmdLine: fmt.Sprintf(`cmd.exe /d /c ping -n 3 127.0.0.1 >nul & del /q "%s" & rmdir "%s"`, filepath.Join(pasta, "PantheraPapiro.exe"), pasta)}
	cmd.Dir = os.TempDir()
	return cmd.Start()
}

func instalado() bool {
	pasta, err := pastaDoPrograma()
	if err != nil {
		return false
	}
	atual, _ := os.Executable()
	return strings.EqualFold(atual, filepath.Join(pasta, "PantheraPapiro.exe"))
}

func pastaTemporaria() string { return filepath.Join(os.TempDir(), "PantheraPapiro") }

// Páginas de apostilas abertas há mais de um dia não ficam ocupando espaço.
func limparAntigas() {
	itens, _ := os.ReadDir(pastaTemporaria())
	for _, item := range itens {
		if info, err := item.Info(); err == nil && strings.HasSuffix(item.Name(), ".html") && time.Since(info.ModTime()) > 24*time.Hour {
			os.Remove(filepath.Join(pastaTemporaria(), item.Name()))
		}
	}
}

func montarPagina(arquivo string) (string, error) {
	var apostila []byte
	if arquivo != "" {
		info, err := os.Stat(arquivo)
		if err != nil {
			return "", errors.New("não achei o arquivo " + arquivo)
		}
		if info.Size() > maximo {
			return "", errors.New("esta apostila passa de 300 MB. Abra pelo site: marianabsctba.github.io/Panthera_Papiro")
		}
		if apostila, err = os.ReadFile(arquivo); err != nil {
			return "", err
		}
		if len(apostila) < 38+len(mime) || string(apostila[38:38+len(mime)]) != mime {
			return "", errors.New("este arquivo não é uma apostila .papiro, ou chegou cortado")
		}
	}
	antes, depois, ok := bytes.Cut(leitor, []byte("@@APOSTILA@@"))
	if !ok {
		return "", errors.New("programa montado sem o leitor")
	}
	if err := os.MkdirAll(pastaTemporaria(), 0o700); err != nil {
		return "", err
	}
	resumo := sha256.New()
	resumo.Write(leitor)
	resumo.Write(apostila)
	destino := filepath.Join(pastaTemporaria(), fmt.Sprintf("%x.html", resumo.Sum(nil)[:12]))
	f, err := os.CreateTemp(pastaTemporaria(), "parcial-*.html")
	if err != nil {
		return "", err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(antes)
	if err == nil {
		codificador := base64.NewEncoder(base64.StdEncoding, f)
		_, err = io.Copy(codificador, bytes.NewReader(apostila))
		if e := codificador.Close(); err == nil {
			err = e
		}
	}
	if err == nil {
		_, err = f.Write(depois)
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return "", err
	}
	return destino, os.Rename(f.Name(), destino)
}

func mostrar(pagina string) error {
	endereco := (&url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(pagina)}).String()
	for _, base := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		for _, navegador := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
			programa := filepath.Join(os.Getenv(base), navegador)
			if _, err := os.Stat(programa); os.Getenv(base) != "" && err == nil {
				return exec.Command(programa, "--app="+endereco, "--window-size=1280,860").Start()
			}
		}
	}
	return exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", endereco).Start()
}

func executar(args []string) error {
	arquivo := ""
	if len(args) > 0 {
		arquivo = args[0]
	}
	switch arquivo {
	case "--instalar":
		return instalar()
	case "--remover":
		return remover()
	case "--pagina": // só monta a página e grava o endereço dela, para teste
		if len(args) != 3 {
			return errors.New("uso: --pagina apostila.papiro saida.txt")
		}
		p, err := montarPagina(args[1])
		if err != nil {
			return err
		}
		return os.WriteFile(args[2], []byte(p), 0o600)
	case "":
		if !instalado() {
			const simNao, sim, info = 0x24, 6, 0x40
			if caixa("Fazer os arquivos .papiro abrirem com dois cliques neste computador?\n\nNão precisa de administrador.", simNao) == sim {
				if err := instalar(); err != nil {
					return err
				}
				caixa("Pronto. Agora é só dar dois cliques em qualquer arquivo .papiro.\n\n"+ajuda, info)
			}
		}
	}
	limparAntigas()
	pagina, err := montarPagina(arquivo)
	if err != nil {
		return err
	}
	return mostrar(pagina)
}

func main() {
	if err := executar(os.Args[1:]); err != nil {
		if len(os.Args) < 2 || !strings.HasPrefix(os.Args[1], "--") {
			caixa("Não deu para abrir: "+err.Error()+".", 0x10)
		}
		os.Exit(1)
	}
}
