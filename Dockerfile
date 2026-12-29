FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY index.html /usr/share/nginx/html/
COPY estilo.css /usr/share/nginx/html/
COPY nous_engine.js /usr/share/nginx/html/
COPY config.js /usr/share/nginx/html/
COPY infrastructure.json /usr/share/nginx/html/

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
