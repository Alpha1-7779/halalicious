# Build several images in one command (locally or in GitHub Actions).
#
#   docker buildx bake -f docker-bake.hcl                 # web, api, worker
#   docker buildx bake -f docker-bake.hcl all             # all-in-one only
#   docker buildx bake -f docker-bake.hcl everything      # all four
#   docker buildx bake -f docker-bake.hcl api --push      # one image, pushed
#   TAG=v0.1.0 docker buildx bake -f docker-bake.hcl --push
#
# Always pass -f: without it, bake also reads docker-compose.yml and merges its services.

variable "REGISTRY" {
  default = "ghcr.io/your-org/halalicious"
}

variable "TAG" {
  default = "dev"
}

group "default" {
  targets = ["web", "api", "worker"]
}

group "everything" {
  targets = ["web", "api", "worker", "all"]
}

target "_common" {
  context    = "."
  dockerfile = "Dockerfile"
  platforms  = ["linux/amd64"]
}

target "web" {
  inherits = ["_common"]
  target   = "web"
  tags     = ["${REGISTRY}-web:${TAG}"]
}

target "api" {
  inherits = ["_common"]
  target   = "api"
  tags     = ["${REGISTRY}-api:${TAG}"]
}

target "worker" {
  inherits = ["_common"]
  target   = "worker"
  tags     = ["${REGISTRY}-worker:${TAG}"]
}

target "all" {
  inherits = ["_common"]
  target   = "all"
  tags     = ["${REGISTRY}-all:${TAG}"]
}
