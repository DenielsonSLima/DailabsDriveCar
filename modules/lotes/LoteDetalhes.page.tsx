import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ITitulo } from '../financeiro/financeiro.types';
import { LotesService, invalidarLotes } from './lotes.service';
import { calcularIndicadoresLote, getTituloPendente, getVendaRecebimentos } from './lotes.utils';
import type { ILoteCatalogos, ILoteUnidade } from './lotes.types';
import { LoteBaixaForm, LoteDespesaForm, LoteVendaForm, LoteIdentificacaoForm } from './components/LoteForms';
import { ErrorMessage, LoteModal, primaryClass, secondaryClass } from './components/LoteUi';
import LoteQuantidadeForm from './components/LoteQuantidadeForm';
import { bloqueioAjusteQuantidade } from './lotes.quantidade';
import LoteResumo from './components/details/LoteResumo';
import LoteEntrada from './components/details/LoteEntrada';
import LoteDespesas from './components/details/LoteDespesas';
import LoteSaidas from './components/details/LoteSaidas';
import LoteFinanceiro from './components/details/LoteFinanceiro';
import { useAuthStore } from '../../store/auth.store';
import { money } from './components/LoteUi';
import type { LoteDetalhesTab } from './components/details/LoteDetailUi';

const tabs: Array<{ id: LoteDetalhesTab; label: string }> = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'entrada', label: 'Entrada' },
  { id: 'despesas', label: 'Despesas' },
  { id: 'saidas', label: 'Saídas' },
  { id: 'financeiro', label: 'Financeiro' },
];

export default function LoteDetalhesPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: LoteDetalhesTab = tabs.find(tab => tab.id === searchParams.get('aba'))?.id || 'resumo';
  const navigateTab = (tab: LoteDetalhesTab) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.delete('recebimento'); next.delete('acao');
      if (tab === 'resumo') next.delete('aba');
      else next.set('aba', tab);
      return next;
    }, { replace: true });
  };
  const queryClient = useQueryClient();
  const profile = useAuthStore(state => state.profile);
  const canEstornar = ['ADMIN', 'OWNER'].includes(String(profile?.role || '').toUpperCase());
  const query = useQuery({ queryKey: ['lote_detalhes', id], queryFn: () => LotesService.getById(id!), enabled: !!id });
  const catalogos = useQuery({ queryKey: ['lotes_catalogos'], queryFn: () => LotesService.getCatalogos() });
  const [form, setForm] = useState<'despesa' | 'venda' | 'quantidade' | null>(null);
  const [titulo, setTitulo] = useState<ITitulo | null>(null);
  const [identificacao, setIdentificacao] = useState<ILoteUnidade | null>(null);
  const [confirm, setConfirm] = useState<{ type: 'cancelar'; id: string; recebido: number } | { type: 'encerrar' } | null>(null);
  const [notice, setNotice] = useState('');
  const detalhes = query.data;
  const refresh = async () => { await invalidarLotes(queryClient, id, detalhes?.lote.pedido_id); };
  useEffect(() => {
    if (!id) return;
    return LotesService.subscribe(id, () => { void invalidarLotes(queryClient, id); });
  }, [id, queryClient]);
  const confirmMutation = useMutation({ mutationFn: async () => { if (confirm?.type === 'cancelar') { if (canEstornar) await LotesService.estornarCancelarVenda(confirm.id, confirm.recebido); else await LotesService.cancelarVenda(confirm.id); } else if (confirm?.type === 'encerrar') await LotesService.encerrar(id!); }, onSuccess: async () => { const message = confirm?.type === 'cancelar' ? 'Venda cancelada, recebimentos estornados e unidades devolvidas ao saldo.' : 'Lote encerrado.'; setConfirm(null); await refresh(); setNotice(message); } });
  if (query.isPending) return <div role="status" className="flex min-h-[50vh] items-center justify-center text-sm font-semibold text-slate-500">Carregando o controle do lote…</div>;
  if (!detalhes) return <div className="mx-auto max-w-xl space-y-4 p-6"><h1 className="dc-page-title text-xl font-semibold text-slate-900">Não foi possível abrir o lote</h1><ErrorMessage error={query.error || new Error('Lote não encontrado.')} /><button className={secondaryClass} onClick={() => query.refetch()}>Tentar novamente</button><Link className="ml-4 text-sm font-bold text-indigo-600" to="/pedidos-compra">Voltar às compras</Link></div>;
  const stats = calcularIndicadoresLote(detalhes);
  const lote = detalhes.lote;
  const bloqueioQuantidade = bloqueioAjusteQuantidade(detalhes);
  const canCreate = !lote.encerrado && !!catalogos.data && !catalogos.isError;
  const pendencias = detalhes.titulos.filter(item => item.status !== 'CANCELADO' && getTituloPendente(item) > 0.005);
  const canClose = !lote.encerrado && stats.disponiveis + stats.reservadas + stats.preparacao === 0 && pendencias.length === 0;
  return <div className="dc-page mx-auto min-w-0 max-w-screen-2xl pb-16">
    <header className="space-y-3">
      <Link to={`/pedidos-compra/${lote.pedido_id}`} className="inline-flex text-xs font-bold text-indigo-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">← Voltar ao pedido de compra</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="dc-page-title min-w-0 break-words text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{lote.descricao}</h1>
        <span className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold normal-case tracking-normal ${lote.encerrado ? 'bg-slate-100 text-slate-500' : 'bg-indigo-50 text-indigo-600'}`}>{lote.encerrado ? 'Encerrado' : 'Em andamento'}</span>
      </div>
      <p className="text-sm text-slate-500">Acompanhe a entrada, as despesas e as saídas do lote.</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className={secondaryClass} disabled={!!bloqueioQuantidade} onClick={() => setForm('quantidade')}>Editar quantidade</button>
        {bloqueioQuantidade && <p className="text-xs text-slate-500">{bloqueioQuantidade}</p>}
      </div>
    </header>
    {notice && <div role="status" className="flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><p>{notice}</p><button aria-label="Dispensar mensagem" onClick={() => setNotice('')}>×</button></div>}
    {query.isRefetchError && <ErrorMessage error={query.error} />}
    {catalogos.isError && <div className="space-y-2"><ErrorMessage error={catalogos.error} /><button className={secondaryClass} onClick={() => catalogos.refetch()}>Recarregar opções dos formulários</button></div>}
    {catalogos.isPending && <p role="status" className="text-sm text-slate-500">Carregando opções para os lançamentos…</p>}

    <div role="group" aria-label="Seções do lote" className="dc-tabs">
      {tabs.map(tab => <button
        key={tab.id}
        type="button"
        aria-pressed={activeTab === tab.id}
        aria-controls="lote-section"
        onClick={() => navigateTab(tab.id)}
        className={`dc-tab rounded-lg px-4 py-2.5 text-xs font-semibold normal-case tracking-normal transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 sm:px-5 ${activeTab === tab.id ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
      >{tab.label}</button>)}
    </div>

    <section id="lote-section" className="space-y-4" aria-label={`${tabs.find(tab => tab.id === activeTab)?.label} do lote`}>
      {activeTab === 'financeiro' && <LoteFinanceiro detalhes={detalhes} canCreate={canCreate} onUpdated={refresh} />}
      {activeTab === 'resumo' && <LoteResumo
        detalhes={detalhes}
        stats={stats}
        canClose={canClose}
        onNavigate={navigateTab}
        onEncerrar={() => { confirmMutation.reset(); setConfirm({ type: 'encerrar' }); }}
      />}
      {activeTab === 'entrada' && <LoteEntrada
        detalhes={detalhes}
        stats={stats}
        canCreate={canCreate}
        onPagar={setTitulo}
        onIdentificar={setIdentificacao}
      />}
      {activeTab === 'despesas' && <LoteDespesas
        detalhes={detalhes}
        stats={stats}
        canCreate={canCreate}
        onPagar={setTitulo}
        onAdicionar={() => setForm('despesa')}
      />}
      {activeTab === 'saidas' && <LoteSaidas
        detalhes={detalhes}
        stats={stats}
        catalogos={catalogos.data}
        canCreate={canCreate}
        onReceber={setTitulo}
        canEstornar={canEstornar}
        onCancelar={vendaId => { confirmMutation.reset(); setConfirm({ type: 'cancelar', id: vendaId, recebido: getVendaRecebimentos(detalhes, vendaId).recebido }); }}
        onRegistrar={() => setForm('venda')}
      />}
    </section>

    {form === 'quantidade' && <LoteQuantidadeForm key={lote.id} detalhes={detalhes} onClose={() => setForm(null)} onSave={async (data, requestId) => { await LotesService.ajustarQuantidade(id!, data, requestId); await refresh(); setNotice('Quantidade e rateio atualizados. Total da compra e pagamentos preservados.'); }} />}
    {form === 'despesa' && catalogos.data && <LoteDespesaForm catalogos={catalogos.data} unidades={detalhes.unidades} onClose={() => setForm(null)} onSave={async (data, requestId) => { await LotesService.registrarDespesa(id!, data, requestId); await refresh(); setNotice('Despesa registrada. Custos e contas atualizados.'); }} />}
    {form === 'venda' && catalogos.data && <LoteVendaForm onCreateCliente={async data => {
      const saved = await LotesService.criarCliente(data);
      queryClient.setQueryData<ILoteCatalogos>(['lotes_catalogos'], current => current ? { ...current, parceiros: [...current.parceiros.filter(item => item.id !== saved.id), { id: saved.id!, nome: saved.nome, tipo: saved.tipo, documento: saved.documento }].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) } : current);
      void queryClient.invalidateQueries({ predicate: query => /parceiros/.test(String(query.queryKey[0])) });
      return saved;
    }} catalogos={catalogos.data} disponiveis={stats.disponiveis} onClose={() => setForm(null)} onSave={async (data, requestId) => { await LotesService.registrarVenda(id!, data, requestId); await refresh(); setNotice('Venda registrada. Quantidade e recebimentos atualizados.'); }} />}
    {titulo && catalogos.data && <LoteBaixaForm titulo={titulo} catalogos={catalogos.data} pendente={getTituloPendente(titulo)} onClose={() => setTitulo(null)} onSave={async data => { await LotesService.baixarTitulo(data); await refresh(); setNotice('Baixa financeira registrada.'); }} />}
    {identificacao && <LoteIdentificacaoForm unidade={identificacao} onClose={() => setIdentificacao(null)} onSave={async data => { await LotesService.identificarUnidade(data); await refresh(); setNotice('Identificação da unidade atualizada.'); }} />}
    {confirm && <LoteModal title={confirm.type === 'cancelar' ? 'Cancelar esta venda?' : 'Encerrar o lote?'} busy={confirmMutation.isPending} onClose={() => setConfirm(null)}><div className="space-y-5"><p className="text-sm leading-relaxed text-slate-600">{confirm.type === 'cancelar' ? `Você realmente deseja cancelar esta venda? As unidades voltarão ao estoque e as parcelas serão canceladas. O valor recebido de ${money(confirm.recebido)} será estornado no financeiro. O histórico será preservado. Nenhum PIX ou reembolso bancário será enviado automaticamente.` : 'Confira o resultado e os pagamentos. O encerramento exige todas as unidades vendidas e nenhuma conta em aberto.'}</p><ErrorMessage error={confirmMutation.error} /><div className="flex justify-end gap-3"><button className={secondaryClass} disabled={confirmMutation.isPending} onClick={() => setConfirm(null)}>Voltar</button><button className={primaryClass} disabled={confirmMutation.isPending} onClick={() => confirmMutation.mutate()}>{confirmMutation.isPending ? 'Processando…' : confirm.type === 'cancelar' ? 'Sim, cancelar e estornar' : 'Confirmar'}</button></div></div></LoteModal>}
  </div>;
}
