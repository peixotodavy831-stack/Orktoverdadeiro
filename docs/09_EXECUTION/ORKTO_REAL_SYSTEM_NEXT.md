# ORKTO Real System — próximo ciclo

**Ponto de retomada mais recente:** proprietário confirmou que o redirect frefbzvte já está salvo e que chegou à tela Hoje pelo Chrome normal. Login manual PASS_OWNER_REPORTED, sem captura de sessão. Leitura administrativa de identidade/membership/sessões NÃO EXECUTADA por limite de uso da revisão automática de aprovação; não contornar por CLI ou navegador. Quando a revisão estiver disponível, retomar leitura sanitizada dos atores A/B sem tokens e conferir identidade/workspace. Não repetir login manual A desnecessariamente. E2E HTTP A/B e demais gates permanecem abertos; ver manual-google-login-owner-report.json e R4.

**Handoff atual:** Google recusou o Chrome do executor com “Este navegador ou app pode não ser seguro”, informado pelo proprietário. Tentativa interrompida; não repetir nem mascarar automação. Confirmar callback do Preview frefbzvte no Supabase e testar frontend manualmente em Chrome normal. Isso não substitui o E2E HTTP A/B, que continua BLOCKED_EXTERNAL. Ver relatório R4 e google-browser-rejection.json; não iniciar executores concorrentes nem exportar sessões.

**Atualização mais recente R4:** o403 foi resolvido usando Preview normal `https://orkto-staging-frefbzvte-peixoto-s-projects1.vercel.app` dentro do projeto staging, mesmo SHA389a9c8. Health/ready200 e clients sem sessão401. O target staging anterior não correspondia a custom environment existente; a regra autorizada não foi aplicada, Trusted Sources permaneceu intacto. Ferramentas3fd27ef usam o novo Preview e callback PKCE já aprovado, sem novo redirect cloud. Executor iniciou Chrome A, aguardando login/2FA humano; depois B. Não iniciar outro executor concorrente nem recriar identidades. G06/G08 e UI OAuth do frontend novo continuam gates específicos, sem PASS implícito. Consultar R4 e recibos antes dos checkpoints abaixo.

**Atualização vigente31/10/2026:** [R4: staging real, core33 e candidato389a9c8](ORKTO_REAL_SYSTEM_R4.md). Supabase/Vercel reconectados;54 migrations confirmadas sem reaplicação, chat privado/grants confirmados, core33 implantada e readback27/27. Candidato READY; Google-only confirmado por settings HTTP200. Ferramentas01f7233 apontam para o novo Preview. Pendência imediata: autorização da regra própria `development → staging` em Trusted Sources, após403 real; não ampliar para produção. Conferir CI disparado e callback/origin exatos antes de login no candidato. Seções R3/R2 abaixo são históricas e não devem reiniciar auditorias já comprovadas.

**Retomada R3 de30/10/2026:** consultar primeiro [homologação e publicador seguro](ORKTO_REAL_SYSTEM_R3.md). O acesso Supabase chegou a funcionar na etapa anterior e houve aplicação/readback da política de chat conforme checkpoint; as ferramentas não estão conectadas nesta retomada. O resultado da última tentativa das migrations51–53 é inconclusivo. Não repetir DDL sem ler o histórico remoto. O bloqueio do publicador para guardas adicionais foi corrigido e testado; ainda sem deploy remoto.

30/10/2026. Continuar exclusivamente em `feat/orkto-real-system-2027`, código R2 `77634fd` (R1 `939426c` preservado). **A missão total não está encerrada. READY_FOR_PRODUCTION_CANDIDATE=NO.**

## Engenharia ainda independente de credenciais

1. O adaptador de eventos e a recuperação após reload estão implementados localmente na R2. Consultar [contrato e gate de publicação/RLS/A+B](ORKTO_REAL_SYSTEM_R2.md); manter o flag OFF até homologação real. Não há broadcast público nem assinatura de DELETE.
2. Ampliar integração HTTP com banco local, preservando GET sem escrita. A recuperação atual lê o resultado durável; não exige gravar novamente o turno nem inferir.
3. Paginação de conversas e histórico completo; limite atual de200 é explícito, não uma promessa de busca em todo o acervo.
4. Regressão de operações completas com PostgreSQL local e mocks somente na fronteira do fornecedor; ampliar UI para erros de quota/revogação/concorrência sem novos direitos comerciais.

## Intervenções externas mínimas

- **Acesso de gerenciamento staging:** reconectar o Supabase à sessão de ferramentas ou executar login seguro do CLI fora do chat. O conector retornou exigência de `link_id`; o CLI não encontrou access token. Não enviar credenciais. A tentativa pelo navegador também não abriu o projeto staging e terminou na lista de organizações. Os valores atuais de Meta/Gemini/Asaas permanecem NOT_VERIFIED, sem inferir ausência.
- **Publicação:** autorizar separadamente um candidato isolado com frontend, API, Edge e migration54 revisados. Confirmar Supabase/projeto Vercel e callback exato antes de publicar; nunca apenas o frontend com a política antiga de chat. Não mudar a PR2 nem usar produção.
- **Google A/B:** usar somente as duas identidades e empresas já aprovadas. Login/2FA direto no Google quando necessário. Sem exportar cookies, JWTs, refresh tokens ou storage para arquivos. Executar G01–G12 reais; expiração natural e replay respeitam a semântica Supabase.
- **IA real:** confirmar modelo, workspace, tarifa vigente, franquia Pulso e teto de gasto expressamente aprovados; cadastrar credencial apenas no secret store. Não iniciar inferência paga somente por existir uma chave.
- **Meta:** conferir app/Embedded Signup/WABA/telefone de teste, callback, HMAC, destinatário e consentimento, limites/custos e autorização de uma rodada controlada de envio. Não usar o cadastro de cliente como aprovação implícita.
- **Asaas:** customer exclusivamente sintético aprovado, workspace de teste autorizado, todos os canais de notificação desativados, sandbox confirmado e API key/webhook secret somente no secret store. Preservar customer/assinatura legados. B01–B13 dependem de autorização específica; billing permanece OFF.
- **Comercial/recuperação:** aprovar franquias, assentos, limites e término de acesso; confirmar recurso de backup e autorizar restore drill. Não contratar plano ou presumir PITR disponível.

Manter cinco planos e preços existentes. Cada nova prova deve indicar SHA da aplicação, versão Edge, migrations e ambiente. Não reutilizar relatórios locais como comprovação de staging. Documentação de fornecedor consultada não é prova de uma conta configurada.

Não existe execução autônoma em segundo plano prometida por este documento. Próximo trabalho parte deste checkpoint, com bloqueios externos explícitos.
