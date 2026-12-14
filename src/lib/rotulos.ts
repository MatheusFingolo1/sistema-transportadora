/** Nomes amigáveis de campos e tabelas, usados no histórico de alterações. */
export const NOME_TABELA: Record<string, string> = {
  postos: "Posto",
  bases: "Base",
  motoristas: "Motorista",
  caminhoes: "Caminhão",
  compartimentos: "Compartimento",
  caminhao_registros: "Histórico administrativo",
  perfis: "Usuário",
  autorizacoes_historico: "Autorização de acesso",
  anexos: "Anexo",
  senhas_cofre: "Senha (cofre)",
};

export const NOME_CAMPO: Record<string, string> = {
  nome: "Nome",
  razao_social: "Razão social",
  cnpj: "CNPJ",
  endereco: "Endereço",
  cidade: "Cidade",
  telefone: "Telefone",
  contato: "Contato",
  observacoes: "Observações",
  ativo: "Ativo",
  distribuidora: "Distribuidora",
  numero_acesso: "Número de acesso",
  placa: "Placa",
  capacidade_total_l: "Capacidade total (L)",
  marca: "Marca",
  modelo: "Modelo",
  ano: "Ano",
  numero: "Número",
  capacidade_l: "Capacidade (L)",
  tipo: "Tipo",
  data: "Data",
  quilometragem: "Quilometragem",
  descricao: "Descrição",
  volume_l: "Volume (L)",
  valor: "Valor (R$)",
  origem: "Origem",
  destino: "Destino",
  papel: "Perfil",
  email: "E-mail",
  posto_id: "Posto vinculado",
  motorista_id: "Motorista vinculado",
  revogado_em: "Revogado em",
  removido_em: "Removido em",
  categoria: "Categoria",
  nome_arquivo: "Arquivo",
  definida_em: "Senha definida em",
  definida_por: "Senha definida por",
};

export const TIPOS_REGISTRO: { valor: string; texto: string }[] = [
  { valor: "manutencao_preventiva", texto: "Manutenção preventiva" },
  { valor: "manutencao_corretiva", texto: "Manutenção corretiva" },
  { valor: "troca_pneus", texto: "Troca de pneus" },
  { valor: "rota", texto: "Rota realizada" },
  { valor: "abastecimento", texto: "Abastecimento" },
  { valor: "observacao", texto: "Observação" },
];
export const NOME_TIPO_REGISTRO = Object.fromEntries(TIPOS_REGISTRO.map((t) => [t.valor, t.texto]));

export type Entidade = "caminhao" | "caminhao_registro" | "motorista" | "posto" | "base";

export const CATEGORIAS_ANEXO: Record<Entidade, string[]> = {
  caminhao: ["Documentação do veículo", "Seguro", "Licenças e certificados", "Inspeções e laudos", "Fotos", "Outros"],
  caminhao_registro: ["Nota fiscal / recibo", "Ordem de serviço", "Fotos", "Outros"],
  motorista: ["Outros"],
  posto: ["Contrato", "Documentos do posto", "Notas fiscais", "Outros"],
  base: ["Documentos", "Outros"],
};
