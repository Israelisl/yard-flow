import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

type Props = Record<string, unknown>;
type Elemento = React.ReactElement<Props>;
type Efeito = { deps?: unknown[]; limpar?: unknown; pendente?: () => unknown };

const mudou = (a?: unknown[], b?: unknown[]) => !a || !b || a.some((v, i) => !Object.is(v, b[i]));

/** Texto visível de um nó, lido da árvore (sem passar por HTML). */
function textoDe(no: unknown): string {
  if (Array.isArray(no)) return no.map(textoDe).join('');
  if (React.isValidElement(no)) return textoDe((no as Elemento).props.children);
  return typeof no === 'string' || typeof no === 'number' ? String(no) : '';
}

/**
 * Monta uma tela sem DOM para testar estado e envio: executa os hooks só do componente dado
 * (os filhos aparecem na árvore, sem estado próprio). Atalho: trocar por Playwright quando ele entrar no CI.
 */
export function montar<P>(componente: (props: P) => unknown, props = {} as P) {
  const celulas: unknown[] = [];
  let indice = 0;
  let sujo = false;
  let arvore: unknown;

  function celula<T>(inicial: () => T): T {
    const i = indice++;
    if (!(i in celulas)) celulas[i] = inicial();
    return celulas[i] as T;
  }
  const memo = (fn: () => unknown, deps?: unknown[]) => {
    const c = celula<{ valor?: unknown; deps?: unknown[] }>(() => ({}));
    if (mudou(c.deps, deps)) Object.assign(c, { valor: fn(), deps });
    return c.valor;
  };
  const efeito = (fn: () => unknown, deps?: unknown[]) => {
    const c = celula<Efeito>(() => ({}));
    if (mudou(c.deps, deps)) Object.assign(c, { pendente: fn, deps });
  };
  const hooks = {
    useState(inicial: unknown) {
      const c = celula(() => ({ valor: typeof inicial === 'function' ? inicial() : inicial }));
      const definir = (novo: unknown) => {
        const valor = typeof novo === 'function' ? novo(c.valor) : novo;
        if (!Object.is(valor, c.valor)) {
          c.valor = valor;
          sujo = true;
        }
      };
      return [c.valor, definir];
    },
    useRef: (inicial: unknown) => celula(() => ({ current: inicial })),
    useCallback: (fn: unknown, deps?: unknown[]) => memo(() => fn, deps),
    useMemo: memo,
    useEffect: efeito,
    useLayoutEffect: efeito,
    useId: () => celula(() => `id-${indice}`),
    useContext: (contexto: { _currentValue: unknown }) => contexto._currentValue,
    useSyncExternalStore: (_assinar: unknown, ler: () => unknown) => ler(),
  };
  const internos = (
    React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }
  ).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

  function renderizar() {
    let voltas = 0;
    do {
      if (++voltas > 50) throw new Error('A tela não para de renderizar.');
      sujo = false;
      indice = 0;
      const anterior = internos.H;
      internos.H = hooks;
      try {
        arvore = componente(props);
      } finally {
        internos.H = anterior;
      }
      for (const c of celulas as Efeito[]) {
        if (!c?.pendente) continue;
        const rodar = c.pendente;
        c.pendente = undefined;
        if (typeof c.limpar === 'function') c.limpar();
        c.limpar = rodar();
      }
    } while (sujo);
  }

  async function assentar() {
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 0));
      if (sujo) renderizar();
    }
  }

  function elementos(no: unknown): Elemento[] {
    if (Array.isArray(no)) return no.flatMap((n) => elementos(n));
    if (!React.isValidElement(no)) return [];
    const el = no as Elemento;
    return [el, ...elementos(el.props.children)];
  }
  function achar(filtro: (el: Elemento) => boolean): Elemento {
    const el = elementos(arvore).find(filtro);
    if (!el) throw new Error('Elemento não encontrado na tela.');
    return el;
  }
  const html = (no: unknown = arvore) => renderToStaticMarkup(no as React.ReactNode);
  const evento = (extra: Props = {}) => ({ preventDefault() {}, stopPropagation() {}, ...extra });
  async function acionar(el: Elemento, nome: string, extra: Props = {}) {
    await (el.props[nome] as (e: unknown) => unknown)(evento(extra));
    if (sujo) renderizar();
    await assentar();
  }
  const porId = (id: string) => achar((el) => el.props.id === id);

  renderizar();
  return {
    assentar,
    elementos: () => elementos(arvore),
    achar,
    porId,
    html: () => html(),
    digitar: (id: string, value: string) => acionar(porId(id), 'onChange', { target: { value } }),
    marcar: (el: Elemento, checked: boolean) => acionar(el, 'onChange', { target: { checked } }),
    clicar: (texto: string) =>
      acionar(
        achar((el) => typeof el.props.onClick === 'function' && textoDe(el).trim() === texto),
        'onClick',
      ),
    /** Envia o formulário que contém o campo com este id. */
    enviar: (idCampo: string) =>
      acionar(
        achar((el) => el.type === 'form' && elementos(el).some((f) => f.props.id === idCampo)),
        'onSubmit',
      ),
  };
}

/** Páginas com `useSearchParams` só embrulham o conteúdo em `<Suspense>`: devolve o componente de dentro. */
export function conteudoDe(pagina: () => unknown): () => unknown {
  return (pagina() as React.ReactElement<{ children: React.ReactElement }>).props.children.type as () => unknown;
}

/** Simula a API do proxy: responde por "MÉTODO /caminho" e guarda os corpos enviados. */
export function simularApi(rotas: Record<string, unknown | (() => Response)>) {
  const envios: { rota: string; corpo: unknown }[] = [];
  const fetchFalso = async (url: string, init: RequestInit = {}) => {
    const rota = `${init.method ?? 'GET'} ${url.replace(/^\/api\/proxy/, '')}`;
    if (init.body) envios.push({ rota, corpo: JSON.parse(String(init.body)) });
    const resposta = rotas[rota] ?? rotas[rota.split('?')[0]] ?? [];
    return typeof resposta === 'function' ? (resposta as () => Response)() : Response.json(resposta);
  };
  return { envios, fetchFalso };
}
