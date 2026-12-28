import React, { useState, useEffect, useId } from 'react';
import { IVeiculo } from '../estoque.types';
import { SociosService } from '../../ajustes/socios/socios.service';
import { ISocio } from '../../ajustes/socios/socios.types';
import EstoqueSocios from './EstoqueSocios';
import { maskCurrency, parseCurrencyToNumber } from '../../../utils/currency';

interface Props {
  formData: Partial<IVeiculo>;
  onChange: (updates: Partial<IVeiculo>) => void;
  onNotification: (msg: string, type: any) => void;
  isConsignacao?: boolean;
  entradaEmLote?: boolean;
}

const FormCardFinance: React.FC<Props> = ({ formData, onChange, isConsignacao = false, entradaEmLote = false }) => {
  const custoId = useId();
  const [sociosDisponiveis, setSociosDisponiveis] = useState<ISocio[]>([]);
  const [custoRaw, setCustoRaw] = useState('');
  const [vendaRaw, setVendaRaw] = useState('');

  // Formata o valor inicial para o input
  useEffect(() => {
    if (formData.valor_custo !== undefined) {
      setCustoRaw(maskCurrency(formData.valor_custo));
    }
    if (formData.valor_venda !== undefined) {
      setVendaRaw(maskCurrency(formData.valor_venda));
    }
  }, [formData.valor_custo, formData.valor_venda]);

  useEffect(() => {
    SociosService.getAll().then(data => {
      const ativos = data.filter(s => s.ativo);
      setSociosDisponiveis(ativos);

      // Auto-preenchimento: Se houver apenas 1 sócio ativo e for um cadastro novo sem sócios vinculados
      if (ativos.length === 1 && !formData.id && (!formData.socios || formData.socios.length === 0)) {
        const socio = ativos[0];
        onChange({
          socios: [{
            socio_id: socio.id!,
            nome: socio.nome,
            porcentagem: 100,
            valor: formData.valor_custo || 0
          }]
        });
      }
    });
  }, [formData.id]); // Adicionado formData.id para garantir o contexto correto

  const handleCurrencyChange = (val: string, field: 'valor_custo' | 'valor_venda') => {
    const masked = maskCurrency(val);
    if (field === 'valor_custo') {
      setCustoRaw(masked);
      const parsed = parseCurrencyToNumber(masked);
      onChange({ valor_custo: parsed });
    } else {
      setVendaRaw(masked);
      const parsedVenda = parseCurrencyToNumber(masked);
      onChange(isConsignacao ? { valor_venda: parsedVenda, valor_custo: 0 } : { valor_venda: parsedVenda });
    }
  };

  // Cálculo de Margem em Tempo Real
  const custo = formData.valor_custo || 0;
  const venda = formData.valor_venda || 0;
  const servicos = formData.valor_custo_servicos || 0;
  const investimento = isConsignacao ? servicos : (custo + servicos);
  const lucro = venda - custo - servicos;
  const margem = investimento > 0 ? (lucro / investimento * 100) : 0;

  return (
    <div className={`dc-panel dc-panel-frame bg-white rounded-2xl border shadow-sm overflow-hidden animate-in slide-in-from-bottom-3 ${isConsignacao ? 'border-violet-200' : 'border-slate-200'}`}>
      <div className={`${isConsignacao ? 'border-violet-100' : 'border-slate-200'} bg-slate-50 p-4 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b transition-colors`}>
        <div className="flex items-center space-x-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-semibold text-lg border ${isConsignacao ? 'bg-violet-50 border-violet-100 text-violet-700' : 'bg-white border-slate-200 text-slate-600'}`}>2</div>
          <h2 className="dc-section-title text-xl font-semibold normal-case tracking-normal">Financeiro & Investimento</h2>
        </div>

        {/* Badge de Lucro Rápido */}
        {!isConsignacao && !entradaEmLote && venda > 0 && (
          <div className={`flex items-center gap-3 px-3 py-2 rounded-2xl border animate-in zoom-in-95 duration-500 ${lucro >= 0 ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-rose-50 border-rose-100 text-rose-700'}`}>
            <div className="text-right">
              <p className="text-xs font-semibold normal-case tracking-normal opacity-70">Resultado Previsto</p>
              <p className="text-lg font-semibold leading-none">{lucro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>
            </div>
            <div className="h-8 w-[1px] bg-slate-200" />
            <div className="text-center">
              <p className="text-xs font-semibold normal-case tracking-normal opacity-70">Margem</p>
              <p className="text-lg font-semibold leading-none">{margem.toFixed(1)}%</p>
            </div>
          </div>
        )}
      </div>
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 space-y-4">
          {isConsignacao ? (
            <div className="space-y-4 animate-in fade-in duration-300">
              <div className="p-5 bg-violet-50 rounded-2xl border border-violet-100">
                <p className="text-xs font-semibold text-violet-400 normal-case tracking-normal mb-2">Entrada por Consignação</p>
                <p className="text-xs font-bold text-violet-800 leading-relaxed">
                  Informe apenas o preço de venda do anúncio. A comissão ou lucro da loja será definido no pedido de venda consignado.
                </p>
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor={custoId} className="block text-xs font-semibold text-slate-500 normal-case mb-3 ml-1 tracking-normal">
                {entradaEmLote ? 'Custo total do lote' : 'Custo de Compra'}
              </label>
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-600 font-bold text-xl">R$</span>
                <input
                  type="text"
                  id={custoId}
                  value={custoRaw}
                  onChange={e => handleCurrencyChange(e.target.value, 'valor_custo')}
                  className="dc-input w-full bg-white border-2 border-slate-100 rounded-xl px-6 py-5 pl-14 text-2xl font-semibold text-[#111827] outline-none focus:border-indigo-500 transition-all shadow-inner"
                />
              </div>
            </div>
          )}
          {!entradaEmLote && <div>
            <label className="block text-xs font-semibold text-emerald-600 normal-case mb-3 ml-1 tracking-normal">Preço de Venda (Anúncio)</label>
            <div className="relative">
              <span className="absolute left-5 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-xl">R$</span>
              <input
                type="text"
                value={vendaRaw}
                onChange={e => handleCurrencyChange(e.target.value, 'valor_venda')}
                className="dc-input w-full bg-white border-2 border-emerald-100 rounded-xl px-6 py-5 pl-14 text-2xl font-semibold text-[#111827] outline-none focus:border-emerald-500 transition-all shadow-sm"
              />
            </div>
          </div>}

          {/* Card Detalhado de Performance */}
          {!isConsignacao && !entradaEmLote && venda > 0 && (
            <div className={`mt-4 p-6 rounded-2xl border-2 animate-in slide-in-from-top-4 duration-500 ${lucro >= 0 ? 'bg-emerald-50 border-emerald-100' : 'bg-rose-50 border-rose-100'}`}>
              <div className="flex justify-between items-end">
                <div>
                  <h3 className={`dc-section-title text-xs font-semibold normal-case tracking-normal mb-1 ${lucro >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>Performance de Venda</h3>
                  <p className={`dc-kpi-value ${lucro >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {lucro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </p>
                </div>
                <div className={`px-4 py-2 rounded-lg font-semibold text-sm ${lucro >= 0 ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-200' : 'bg-rose-500 text-white shadow-sm shadow-rose-200'}`}>
                  {margem.toFixed(1)}%
                </div>
              </div>

              <div className="mt-4 pt-6 border-t border-black/5 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-bold text-slate-600 normal-case tracking-normal">Investimento Total</p>
                  <p className="text-sm font-semibold text-slate-700 normal-case">{investimento.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>
                </div>
                {servicos > 0 && (
                  <div>
                    <p className="text-xs font-bold text-slate-600 normal-case tracking-normal">Custo de Serviços</p>
                    <p className="text-sm font-semibold text-slate-700 normal-case">{servicos.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="lg:col-span-7">
          {isConsignacao ? (
            <div className="h-full min-h-0 rounded-2xl border border-violet-100 bg-violet-50/60 p-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-violet-400 normal-case tracking-normal mb-3">Comissão na Venda</p>
              <h3 className="dc-section-title text-sm font-semibold text-violet-950 normal-case tracking-normal">Sem custo de aquisição neste cadastro</h3>
              <p className="text-sm font-semibold text-violet-700/80 leading-relaxed mt-3">
                Para consignação, o financeiro da loja será composto pelo lucro/comissão informado no pedido de venda.
              </p>
            </div>
          ) : (
            <EstoqueSocios
              sociosDisponiveis={sociosDisponiveis}
              sociosVinculados={formData.socios || []}
              valorCustoTotal={formData.valor_custo || 0}
              onChange={newSocios => onChange({ socios: newSocios })}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default FormCardFinance;
