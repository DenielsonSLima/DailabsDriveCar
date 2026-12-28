-- Cancelamento de lançamento equivocado: desfaz somente movimentos desta venda,
-- preservando histórico em audit_logs. Não aciona banco, PIX ou reembolso externo.
BEGIN;
CREATE FUNCTION drivecar_private.estornar_cancelar_venda_lote_impl(p_venda_id uuid,p_recebido_esperado numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='America/Maceio' AS $$
DECLARE
  v public.venda_pedidos%ROWTYPE;
  l public.est_lotes%ROWTYPE;
  t public.fin_titulos%ROWTYPE;
  b record;
  recebido numeric;
  desconto numeric;
  acrescimo numeric;
  total numeric;
BEGIN
  SELECT * INTO v FROM public.venda_pedidos WHERE id=p_venda_id;
  SELECT * INTO l FROM public.est_lotes WHERE id=v.lote_id FOR UPDATE;
  PERFORM drivecar_private.assert_lote_org(l.organization_id);
  IF NOT EXISTS(SELECT 1 FROM public.organization_members m WHERE m.organization_id=l.organization_id AND m.user_id=auth.uid() AND lower(m.role) IN ('admin','owner')) THEN
    RAISE EXCEPTION 'Somente administradores da empresa podem estornar uma venda.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT v FROM public.venda_pedidos WHERE id=p_venda_id FOR UPDATE;
  IF v.organization_id IS DISTINCT FROM l.organization_id OR v.lote_id IS DISTINCT FROM l.id THEN
    RAISE EXCEPTION 'Venda não pertence ao lote.' USING ERRCODE='42501';
  END IF;
  IF v.status='CANCELADO' THEN RETURN; END IF;
  IF l.encerrado OR v.status<>'CONCLUIDO' THEN RAISE EXCEPTION 'A venda deve estar concluída e o lote aberto.'; END IF;
  IF p_recebido_esperado IS NULL OR p_recebido_esperado<0 OR p_recebido_esperado<>round(p_recebido_esperado,2) THEN RAISE EXCEPTION 'Confirme o valor recebido exibido na venda.'; END IF;
  PERFORM 1 FROM public.est_veiculos u JOIN public.venda_lote_itens i ON i.veiculo_id=u.id WHERE i.venda_id=v.id ORDER BY u.id FOR UPDATE OF u;
  IF (SELECT count(*) FROM public.venda_lote_itens i WHERE i.venda_id=v.id) IS DISTINCT FROM v.quantidade_lote::bigint
    OR v.quantidade_lote IS NULL OR v.quantidade_lote<1 OR EXISTS (
      SELECT 1 FROM public.venda_lote_itens i LEFT JOIN public.est_veiculos u ON u.id=i.veiculo_id
      WHERE i.venda_id=v.id AND (i.organization_id IS DISTINCT FROM l.organization_id OR i.lote_id IS DISTINCT FROM l.id
        OR u.organization_id IS DISTINCT FROM l.organization_id OR u.lote_id IS DISTINCT FROM l.id OR u.status IS DISTINCT FROM 'VENDIDO'
        OR i.status_anterior IS DISTINCT FROM 'DISPONIVEL' OR EXISTS(
          SELECT 1 FROM public.venda_lote_itens other JOIN public.venda_pedidos s ON s.id=other.venda_id
          WHERE other.veiculo_id=i.veiculo_id AND s.id<>v.id AND s.status='CONCLUIDO'))) THEN
    RAISE EXCEPTION 'Vínculos de estoque divergentes; nenhum estorno foi feito.';
  END IF;
  PERFORM 1 FROM public.fin_titulos WHERE venda_pedido_id=v.id ORDER BY id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.fin_titulos f WHERE (f.origem_id=v.id OR f.pedido_id=v.id) AND f.venda_pedido_id IS DISTINCT FROM v.id)
    OR EXISTS(SELECT 1 FROM public.fin_titulos f WHERE f.venda_pedido_id=v.id AND
      (f.organization_id IS DISTINCT FROM l.organization_id OR f.lote_id IS DISTINCT FROM l.id OR f.tipo IS DISTINCT FROM 'RECEBER'
      OR f.origem_tipo IS DISTINCT FROM 'PEDIDO_VENDA' OR f.origem_id IS DISTINCT FROM v.id OR f.status='CANCELADO'
      OR NOT EXISTS(SELECT 1 FROM public.venda_lote_itens i WHERE i.venda_id=v.id AND i.veiculo_id=f.veiculo_id))) THEN
    RAISE EXCEPTION 'Títulos vinculados divergentes; revise o financeiro.';
  END IF;
  SELECT coalesce(sum(valor_total),0),coalesce(sum(valor_pago),0) INTO total,recebido FROM public.fin_titulos WHERE venda_pedido_id=v.id;
  IF total IS DISTINCT FROM v.valor_venda OR recebido IS DISTINCT FROM p_recebido_esperado THEN
    RAISE EXCEPTION 'Os recebimentos mudaram. Atualize a venda e confirme novamente.';
  END IF;
  PERFORM 1 FROM public.fin_transacoes tr JOIN public.fin_titulos f ON f.id=tr.titulo_id WHERE f.venda_pedido_id=v.id ORDER BY tr.id FOR UPDATE OF tr;
  IF EXISTS(SELECT 1 FROM public.fin_transacoes tr JOIN public.fin_titulos f ON f.id=tr.titulo_id WHERE f.venda_pedido_id=v.id AND
    (tr.organization_id IS DISTINCT FROM l.organization_id OR tr.valor<=0 OR tr.transferencia_id IS NOT NULL OR tr.retirada_id IS NOT NULL
     OR NOT coalesce((tr.tipo_transacao='RECEBIMENTO_TITULO' AND tr.tipo='ENTRADA' AND tr.conta_origem_id IS NOT NULL)
       OR (tr.tipo_transacao='DESCONTO_TITULO' AND tr.tipo='ENTRADA' AND tr.conta_origem_id IS NULL)
       OR (tr.tipo_transacao='ACRESCIMO_TITULO' AND tr.tipo='SAIDA' AND tr.conta_origem_id IS NULL),false))) THEN
    RAISE EXCEPTION 'Movimentação financeira não reconhecida; estorno bloqueado.';
  END IF;
  FOR t IN SELECT * FROM public.fin_titulos WHERE venda_pedido_id=v.id LOOP
    SELECT coalesce(sum(valor) FILTER(WHERE tipo_transacao='RECEBIMENTO_TITULO'),0),
      coalesce(sum(valor) FILTER(WHERE tipo_transacao='DESCONTO_TITULO'),0),
      coalesce(sum(valor) FILTER(WHERE tipo_transacao='ACRESCIMO_TITULO'),0)
      INTO recebido,desconto,acrescimo FROM public.fin_transacoes WHERE titulo_id=t.id;
    IF recebido IS DISTINCT FROM coalesce(t.valor_pago,0) OR desconto IS DISTINCT FROM coalesce(t.valor_desconto,0)
      OR acrescimo IS DISTINCT FROM coalesce(t.valor_acrescimo,0) THEN RAISE EXCEPTION 'O título não concilia com suas movimentações.'; END IF;
  END LOOP;
  -- Bloquear contas em ordem estável; não alterar manualmente saldo (trigger já faz isso).
  FOR b IN SELECT tr.conta_origem_id id,sum(tr.valor) amount FROM public.fin_transacoes tr JOIN public.fin_titulos f ON f.id=tr.titulo_id
    WHERE f.venda_pedido_id=v.id AND tr.conta_origem_id IS NOT NULL GROUP BY tr.conta_origem_id ORDER BY tr.conta_origem_id LOOP
    PERFORM 1 FROM public.fin_contas_bancarias c WHERE c.id=b.id AND c.organization_id=l.organization_id
      AND (c.permite_negativo OR c.saldo_atual>=b.amount) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Conta financeira inválida ou saldo insuficiente para o estorno.'; END IF;
  END LOOP;
  PERFORM 1 FROM public.venda_pedidos_pagamentos WHERE pedido_id=v.id ORDER BY id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.venda_pedidos_pagamentos p WHERE p.pedido_id=v.id AND p.organization_id IS DISTINCT FROM l.organization_id) THEN
    RAISE EXCEPTION 'Composição de recebimento divergente.';
  END IF;
  PERFORM drivecar_private.lote_open(l.id);
  -- Os triggers existentes de auditoria, saldo e totais são executados em cada exclusão.
  DELETE FROM public.fin_transacoes tr USING public.fin_titulos f WHERE tr.titulo_id=f.id AND f.venda_pedido_id=v.id;
  INSERT INTO public.audit_logs(organization_id,user_id,table_name,record_id,action,old_data,new_data)
    SELECT l.organization_id,auth.uid(),'venda_pedidos_pagamentos',p.id,'DELETE',to_jsonb(p),NULL
    FROM public.venda_pedidos_pagamentos p WHERE p.pedido_id=v.id;
  DELETE FROM public.venda_pedidos_pagamentos WHERE pedido_id=v.id;
  -- A ação existente só aceita títulos sem movimentos, devolve unidades e cancela títulos/venda.
  PERFORM drivecar_private.cancelar_venda_lote_impl(v.id);
END;
$$;
CREATE FUNCTION public.estornar_cancelar_venda_lote(p_venda_id uuid,p_recebido_esperado numeric)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT drivecar_private.estornar_cancelar_venda_lote_impl(p_venda_id,p_recebido_esperado);
$$;
REVOKE ALL ON FUNCTION public.estornar_cancelar_venda_lote(uuid,numeric),drivecar_private.estornar_cancelar_venda_lote_impl(uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.estornar_cancelar_venda_lote(uuid,numeric),drivecar_private.estornar_cancelar_venda_lote_impl(uuid,numeric) TO authenticated;
COMMIT;
