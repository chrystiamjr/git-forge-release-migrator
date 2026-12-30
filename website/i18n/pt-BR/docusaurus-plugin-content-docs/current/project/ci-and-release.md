---
sidebar_position: 3
title: CI e Release
---

## Fluxo de releases

Abra os PRs de desenvolvimento para `control-room`. Cada PR passa pelas verificações principais, testes
visuais e revisão humana. O cenário de nova tentativa no desktop é informativo quando selecionado.
Os merges de integração acumulam mudanças sem publicar versões.

Às sextas-feiras às 16h de Brasília ou por execução manual, **Promote Control Room** abre um único PR
de `release/control-room` para `main` com os commits pendentes. Novos merges atualizam o PR aberto.
Revise o novo commit. A aceitação do desktop é obrigatória nessa etapa. Use um commit de merge.
Após o merge, o semantic-release calcula a versão e atualiza o changelog, a tag e os artefatos quando aplicável.
Mudanças apenas em documentação e CI não geram uma nova versão.

## Pipelines principais

- `.github/workflows/quality-checks.yml` roda em `pull_request`
- `.github/workflows/release.yml` roda em `push` para `main`
- `.github/workflows/docs.yml` faz build e deploy do site Docusaurus

## Progresso da revisão automatizada

Cada PR tem um comentário **Required tests** do bot que também mostra o progresso da revisão: aguardando CI,
preparando, avaliação na fila ou em execução, publicando e concluída/com falha/cancelada/ignorada. Cada atualização
inclui horário UTC e um link para os checks ou o workflow da revisão. O status descreve etapas do workflow, não uma
porcentagem nem a atividade do modelo em tempo real.

As atualizações acompanham o commit e a tentativa atuais, preservam as evidências dos testes e não substituem a revisão
humana. As etapas de progresso têm limite de um minuto; seus erros ficam visíveis no Actions sem interromper a revisão.
Esse limite do progresso não se aplica ao job de publicação do parecer.
O bot edita o mesmo comentário em vez de publicar outro a cada etapa. Alterações no revisor entram em vigor após
merge na branch padrão. Se o status não puder ser atualizado, consulte o estado atual pelo link do workflow.

## Comportamento de release

- artefatos são gerados para Linux, Windows, macOS Intel e macOS Apple Silicon
- semantic-release publica a partir de `main`
- a documentação pública é gerada a partir de `website/`

## Gates de entrega de tickets

Validação local não conclui o ticket. A entrega para em Review com o PR e suas evidências de aceite até o mantenedor revisar o head atual e realizar merge manual. No modo solo, um comentário humano `/reviewed` permite à automação registrar o SHA do head atual em um check persistente; `/reviewed <sha>` seleciona a revisão explicitamente; aprovação do bot é auxiliar. Um novo head exige nova revisão. Outros comentários e alterações nas etiquetas ou na descrição do PR não invalidam a revisão do mesmo head.

Para branches deste repositório, publique `/reviewed` depois que um check do GitHub Actions começar para o commit atual. A última atualização da branch precisa ser anterior ao comentário, mesmo que um force push restaure um commit antigo.

Para PRs de forks, use `/reviewed <sha-completo-do-head-atual>` após revisar essa versão. Use o mesmo comando se o GitHub não conseguir confirmar o check ou a atividade da branch.

Quality Checks compara cobertura de produção com uma medição isolada do commit-base, compila docs EN/PT-BR alteradas antes do merge e executa comparação de goldens da GUI no ambiente canônico. Nos PRs para `control-room` ou `main`, o check `ticket-validation` exige que `test` e `gui-visual` passem. Nas promoções para `main`, o check `desktop-pilot` também precisa passar. Relatórios e imagens ficam em artefatos do CI; alterações de baseline precisam de revisão humana.

O projeto acompanha o trabalho no Linear. O CI do GitHub valida a revisão testada independentemente de credenciais, vínculos ou estado do tracker. O workflow Ticket Delivery usa código da branch padrão para verificar a decisão do mantenedor no SHA atual do PR. A comparação visual canônica roda no macOS 15. Uma migração de runner gera imagens candidatas para inspeção humana antes de atualizar as referências.

Veja o [playbook de testes](https://github.com/chrystiamjr/git-forge-release-migrator/blob/main/docs/engineering/testing-playbook.md) e o [contrato de entrega](https://github.com/chrystiamjr/git-forge-release-migrator/blob/main/docs/engineering/ticket-delivery.md).
