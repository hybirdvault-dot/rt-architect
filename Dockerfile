# RTArchitect CLI in a container — built from the sdist-equivalent tree.
#
#   build:  docker build -t rtarch .
#   run:    docker run --rm -v "$PWD:/logs" rtarch \
#             analyze /logs/capture.txt \
#             -s /usr/local/share/rtarchitect/scenarios/brake_demo.json \
#             -o /logs/report.html
#
# Published as ghcr.io/hybirdvault-dot/rt-architect on every release tag.

FROM python:3.12-slim

COPY pyproject.toml README.md LICENSE NOTICE ./
COPY rtarch/ rtarch/
COPY scenarios/ /usr/local/share/rtarchitect/scenarios/

RUN pip install --no-cache-dir . && rm -rf rtarch/

RUN useradd --create-home rtarch
USER rtarch
WORKDIR /logs

ENTRYPOINT ["rtarch"]
CMD ["--help"]
