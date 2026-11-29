COMPOSE := docker compose --env-file .env -f devops/docker-compose.prod.yml

.PHONY: help all up build restart stop down clean fclean \
        status logs backup restore clean-images re

help:
	@printf '%s\n' \
		'make up               Build images and start production' \
		'make build            Build Backend + Nginx (includes Frontend)' \
		'make restart          Stop and start production without rebuilding' \
		'make status           Show production services' \
		'make logs             Follow Backend and Nginx logs' \
		'make backup           Backup MySQL database' \
		'make restore BACKUP=backups/<file>.tgz   Restore a selected backup' \
		'make stop             Stop production containers' \
		'make down             Remove containers; preserve volumes/images' \
		'make clean            Same as make down' \
		'make fclean           Delete project containers, networks, volumes and service images' \
		'make re               Run fclean, then build and start again' \
		'make clean-images     Remove unused dangling images across Docker (asks for confirmation)'

all: up

build:
	$(COMPOSE) build backend nginx

up: build
	$(COMPOSE) up --wait
	$(COMPOSE) exec -T nginx nginx -s reload

restart:
	$(COMPOSE) stop
	$(COMPOSE) up --wait

status:
	$(COMPOSE) ps -a

logs:
	$(COMPOSE) logs -f backend nginx

backup:
	$(COMPOSE) run --rm --no-deps -T backup dump --once

restore:
	@test -n "$(BACKUP)" || { echo "Usage: make restore BACKUP=backups/<file>.tgz"; exit 1; }
	$(COMPOSE) stop backend backup
	$(COMPOSE) run --rm --no-deps -T backup restore --target=/backups "$(notdir $(BACKUP))"
	$(COMPOSE) up --wait --no-deps backend backup

stop:
	$(COMPOSE) stop

down:
	$(COMPOSE) down

clean: down

fclean:
	$(COMPOSE) down --volumes --rmi all

re:
	$(MAKE) fclean
	$(MAKE) up

clean-images:
	docker image prune
