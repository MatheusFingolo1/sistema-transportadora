/** Definição dos cadastros simples (postos, bases e motoristas). */
export type DefCampo = {
  nome: string;
  rotulo: string;
  obrigatorio?: boolean;
  tipo?: "texto" | "longo";
  ajuda?: string;
  padrao?: RegExp;
  mensagemPadrao?: string;
  inputMode?: "numeric";
  maxLength?: number;
};

export type DefCadastro = {
  tabela: "postos" | "bases" | "motoristas" | "produtos";
  rota: string;
  singular: string;
  plural: string;
  entidade: "posto" | "base" | "motorista" | null;
  campos: DefCampo[];
};

export const CADASTROS: Record<DefCadastro["tabela"], DefCadastro> = {
  postos: {
    tabela: "postos",
    rota: "/informacoes/postos",
    singular: "posto",
    plural: "Postos",
    entidade: "posto",
    campos: [
      { nome: "nome", rotulo: "Nome", obrigatorio: true },
      { nome: "razao_social", rotulo: "Razão social" },
      { nome: "cnpj", rotulo: "CNPJ" },
      { nome: "endereco", rotulo: "Endereço" },
      { nome: "cidade", rotulo: "Cidade" },
      { nome: "telefone", rotulo: "Telefone" },
      { nome: "contato", rotulo: "Contato" },
      { nome: "observacoes", rotulo: "Observações", tipo: "longo" },
    ],
  },
  bases: {
    tabela: "bases",
    rota: "/informacoes/bases",
    singular: "base",
    plural: "Bases",
    entidade: "base",
    campos: [
      { nome: "nome", rotulo: "Nome", obrigatorio: true },
      { nome: "distribuidora", rotulo: "Distribuidora" },
      { nome: "endereco", rotulo: "Endereço" },
      { nome: "cidade", rotulo: "Cidade" },
      { nome: "telefone", rotulo: "Telefone" },
      { nome: "observacoes", rotulo: "Observações", tipo: "longo" },
    ],
  },
  motoristas: {
    tabela: "motoristas",
    rota: "/informacoes/motoristas",
    singular: "motorista",
    plural: "Motoristas",
    entidade: "motorista",
    campos: [
      { nome: "nome", rotulo: "Nome", obrigatorio: true },
      {
        nome: "numero_acesso",
        rotulo: "Número de acesso",
        ajuda: "5 primeiros números do CPF, incluindo zeros no início. Usado para entrar no sistema.",
        padrao: /^\d{5}$/,
        mensagemPadrao: "O número de acesso deve ter exatamente 5 números.",
        inputMode: "numeric",
        maxLength: 5,
      },
      {
        nome: "telefone",
        rotulo: "Celular (WhatsApp)",
        ajuda: "Com DDD, por exemplo (21) 99999-8888. É por este número que o bot de WhatsApp reconhece o motorista.",
        inputMode: "numeric",
      },
      { nome: "observacoes", rotulo: "Observações", tipo: "longo" },
    ],
  },
  produtos: {
    tabela: "produtos",
    rota: "/informacoes/produtos",
    singular: "produto",
    plural: "Produtos",
    entidade: null,
    campos: [
      { nome: "nome", rotulo: "Nome", obrigatorio: true, ajuda: "Como o produto aparece na programação e na mensagem (ex.: Gasolina comum)." },
      { nome: "observacoes", rotulo: "Observações", tipo: "longo" },
    ],
  },
};
