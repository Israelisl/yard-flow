FROM postgres:16-alpine

# O gosu oficial vem compilado com Go desatualizado; o su-exec faz a mesma troca de usuário.
# Na imagem oficial, /usr/local/bin/su-exec é um link para o gosu e precisa sair junto.
# O último comando derruba o build se a troca de usuário não funcionar.
RUN apk upgrade --no-cache \
  && apk add --no-cache su-exec \
  && rm -f /usr/local/bin/gosu /usr/local/bin/su-exec \
  && ln -s /sbin/su-exec /usr/local/bin/gosu \
  && test "$(gosu postgres id -un)" = postgres
