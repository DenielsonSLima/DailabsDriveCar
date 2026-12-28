
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { IPedidoCompra } from '../../pedidos-compra.types';
import VehicleInOrderCard from './vehicle-card/VehicleInOrderCard';
import { getEntradaLote } from '../../entrada-lote';

interface Props {
  pedido: IPedidoCompra;
  onUnlink: (veiculoId: string) => void;
  isConcluido: boolean;
  intencaoLote?: boolean;
}

const VeiculosPedidoList: React.FC<Props> = ({ pedido, onUnlink, isConcluido, intencaoLote = false }) => {
  const navigate = useNavigate();
  const veiculosList = pedido.veiculos || [];
  const loteConfigurado = veiculosList.some(v => !!v.entrada_lote_quantidade);
  const fichaLote = veiculosList.length === 1 ? veiculosList[0] : undefined;
  const entradaLote = getEntradaLote(fichaLote);
  const podeNovoLote = !isConcluido && !veiculosList.length && !pedido.forma_pagamento?.nome?.toLowerCase().includes('consigna');
  const destinoLote = `/pedidos-compra/${pedido.id}/adicionar-lote`;

  return (
    <div className="space-y-8">
      {/* Header Interno do Bloco de Veículos */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-50 pb-6">
        <div>
          <h3 className="dc-section-title font-[900] text-slate-900 normal-case tracking-normal flex items-center">
            Inventário do Pedido
            <span className="ml-3 px-3 py-1 bg-indigo-600 text-white text-xs rounded-full font-semibold shadow-sm shadow-indigo-100">
              {entradaLote?.quantidade || veiculosList.length}
            </span>
          </h3>
          <p className="text-xs text-slate-400 font-semibold normal-case tracking-normal mt-1">Ativos vinculados a este contrato</p>
        </div>

        <div className="flex flex-wrap gap-2">
        {podeNovoLote && <button type="button" onClick={() => navigate(destinoLote)} className="dc-button px-4 py-2.5 rounded-xl border border-indigo-200 text-indigo-700 font-semibold text-xs hover:bg-indigo-50">Cadastrar lote</button>}
        {!isConcluido && !loteConfigurado && !intencaoLote && (
          <button
            onClick={() => navigate(`/pedidos-compra/${pedido.id}/adicionar-veiculo`)}
            className="dc-button px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-semibold normal-case tracking-normal hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-100 flex items-center active:scale-95 group"
          >
            <div className="w-5 h-5 bg-white/20 rounded-lg flex items-center justify-center mr-3 group-hover:rotate-90 transition-transform">
               <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
               </svg>
            </div>
            Adicionar Veículos
          </button>
        )}
        </div>
      </div>

      {veiculosList.length === 0 ? (
        <div
          onClick={() => { if (isConcluido) return; if (intencaoLote) { if (podeNovoLote) navigate(destinoLote); return; } navigate(`/pedidos-compra/${pedido.id}/adicionar-veiculo`); }}
          className="rounded-2xl border-4 border-dashed border-slate-100 p-20 text-center group hover:border-indigo-200 hover:bg-indigo-50/10 transition-all cursor-pointer"
        >
          <div className="w-20 h-20 bg-slate-50 text-slate-300 rounded-2xl flex items-center justify-center mx-auto mb-6 group-hover:scale-105 group-hover:bg-indigo-100 group-hover:text-indigo-600 transition-all shadow-sm">
             <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
               <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
             </svg>
          </div>
          <h4 className="dc-section-title font-semibold text-slate-400 normal-case tracking-normal group-hover:text-slate-900 transition-colors">{intencaoLote ? 'Cadastrar ficha do lote' : 'Vincule um Ativo'}</h4>
          <p className="text-slate-400 text-xs font-semibold normal-case tracking-normal mt-2 opacity-60">{intencaoLote ? (podeNovoLote ? 'Informe os dados comuns do lote.' : 'Esta compra não permite entrada em lote.') : 'Escolha uma entrada individual ou cadastre um lote.'}</p>
        </div>
      ) : entradaLote && fichaLote ? (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-5 space-y-3">
          <p className="text-xs font-semibold text-indigo-700">Ficha do lote · aguardando confirmação</p>
          <h4 className="text-lg font-semibold text-slate-900">{entradaLote.descricao}</h4>
          <p className="text-sm text-slate-700">{entradaLote.quantidade} unidades · Custo total: {Number(fichaLote.valor_custo || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>
          {!isConcluido && <div className="flex flex-wrap gap-2">
            <button type="button" className="dc-button px-4 py-2 rounded-xl border border-indigo-200 bg-white text-indigo-700 text-sm font-semibold" onClick={() => navigate(`/pedidos-compra/${pedido.id}/veiculo/editar/${fichaLote.id}?tipo=lote`)}>Editar ficha do lote</button>
            <button type="button" className="dc-button px-4 py-2 rounded-xl text-rose-700 text-sm font-semibold" onClick={() => onUnlink(fichaLote.id!)}>Remover ficha do lote</button>
          </div>}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {veiculosList.map((v) => (
            <VehicleInOrderCard
              key={v.id}
              veiculo={v}
              pedidoId={pedido.id}
              isConcluido={isConcluido}
              onUnlink={onUnlink}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default VeiculosPedidoList;
