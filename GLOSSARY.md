# Glossário

- **Anunciado**: anime que ainda não estreou e tem pelo menos mês e ano de estreia.
- **Anunciado sem data**: anime que ainda não estreou e tem só o ano de estreia ou nenhuma data.
- **Modo de idioma**: o que uma série aceita baixar: Legenda pt-BR (padrão), Legenda EN + tradução (o Lingarr traduz e o Sonarr troca pelo pt-BR quando sair) ou Dublado pt-BR (só áudio em português).
- **Série com tradução**: série cujos episódios recebem legenda pt-BR traduzida automaticamente quando só têm legenda em inglês.
  _Avoid_: tag, include
- **Episódio com tradução**: episódio de uma série que não é de tradução, baixado com Legenda EN só para ele e traduzido pelo Lingarr. O Sonarr não troca o arquivo pelo pt-BR quando sair: a troca é manual, pela busca do episódio.
- **Série anime**: série que o Sonarr numera também pelo episódio absoluto, como os fansubs ("Título - 02"), e casa com os títulos de cena de cada temporada.
- **Fila de tradução**: os episódios que o Lingarr tem para traduzir a legenda para pt-BR, com status Na fila, Traduzindo, Concluída, Falhou ou Cancelada.
- **Sem legenda para traduzir**: episódio de uma Série com tradução, ou Episódio com tradução, cujo arquivo não traz legenda em inglês, então o Lingarr não tem o que traduzir.
- **Legenda extraída**: arquivo `.srt` que o Lingarr cria ao lado do vídeo com uma legenda que já está dentro dele; só a em inglês e a em português têm uso.
- **Legendas do episódio**: para cada episódio com arquivo, o estado da legenda em pt (Embutida, Externa, Traduzindo, Na fila, Falhou ou Nenhuma) e em en (Embutida, Externa ou Nenhuma).
- **Tradutor**: o modelo local (Ollama no PC) que o Lingarr usa; fora do ar, a Fila de tradução fica parada.
- **Lixeira**: lugar onde ficam os arquivos apagados durante 7 dias, antes de sumirem de vez.
- **Apagar do disco**: tirar o arquivo de um episódio, de uma temporada ou de uma série inteira, mandando para a Lixeira.
- **Tamanho da série**: espaço que os arquivos da série ocupam no disco.
  _Avoid_: tamanho para quantidade de episódios
- **Temporada de anime**: período de estreias do AniList: inverno, primavera, verão ou outono de um ano.
  _Avoid_: season
- **Temporada da série**: uma temporada numerada (T1, T2…) de uma série no Sonarr.
- **Situação no Sonarr**: o que a biblioteca já tem de um anime da Temporada de anime: No Sonarr, Provável, Temporada não monitorada, Temporada não listada ou Fora do Sonarr.
- **Sugestão de link**: item de um Catálogo proposto como Link de conector de um mangá cadastrado, porque as capas se parecem; o usuário aceita ou recusa.
- **Sugestão recusada**: Sugestão de link que você recusou; ela não volta sozinha quando as sugestões são recalculadas, só com Desfazer.
- **Origem da sugestão**: o que fez a Sugestão de link aparecer: Capa, Título ou Capa + título.
- **Possível duplicata**: Sugestão de link cujo item do Catálogo já está ligado a outro mangá cadastrado; indica que os dois mangás podem ser a mesma obra.
- **Sem lançamento**: episódio faltando, monitorado, já exibido e já buscado, que não está na fila de download; a busca não achou nada que o Modo de idioma e a qualidade aceitem.
- **Pendência**: algo que pede ação sua em outra tela: Sem legenda para traduzir, Falha de tradução, Torrent parado, Erro de transcode ou Capítulo bloqueado recente.
- **Pendência ignorada**: Pendência que você tirou da lista e do contador; volta se mudar.
- **Nome no Nyaa**: outro nome com que uma série da biblioteca aparece nos lançamentos (em geral o japonês), ligado à série do Sonarr; no Torznab vira o nome do Sonarr, e a busca pelo nome do Sonarr também traz os lançamentos com esse nome.
- **Fonte dublada**: de onde o manager-apis baixa, por link direto, um episódio dublado para importar no Sonarr: o FenixFlix, e o AnimesFHD de reserva, só quando o FenixFlix não tem o episódio dublado. Só em séries no Modo de idioma Dublado pt-BR.
- **Série no AnimesFHD**: ligação opcional de uma série da biblioteca à entrada dela no AnimesFHD (em geral a Dublado), para ele servir de reserva na Fonte dublada. Sem id do IMDb no Sonarr, é a única fonte da série.
