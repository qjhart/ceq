FROM postgres:18-bookworm
# standard postgres 18 on Debian Bookworm with PostGIS is not recent enough for polygon coverages, need libgeos>3.14: 2026/01/01
#FROM debian:unstable
RUN sed -i -e 's/bookworm/sid/g' -e 's/-updates//g' -e 's/-security//g' /etc/apt/sources.list.d/debian.sources /etc/apt/sources.list.d/pgdg.list && apt-get update && apt-get upgrade -y && apt-get full-upgrade -y && apt-get clean && apt-get autoremove -y

#MAINTAINER Quinn Hart <qjhart@ucdavis.edu>
#ENV PG_MAJOR=18
RUN apt-get update \
    && apt-get install -y git-core \
    postgresql-server-dev-$PG_MAJOR \
    postgis postgresql-$PG_MAJOR-postgis-3 postgresql-$PG_MAJOR-postgis-3-scripts \
    curl less \
#    build-essential pkg-config libtinfo6 \
#    libc++-dev libc++abi-dev \
#  postgresql-$PG_MAJOR-plv8 \
#  libv8-dev \
  && rm -rf /var/lib/apt/lists/*



#RUN wget https://github.com/plv8/plv8/archive/v2.3.14.tar.gz && \
#  tar -xvzf v2.3.14.tar.gz && cd plv8-2.3.14
#  && make

# Put at end to stop remaking everytime :)
COPY initdb.d/ /docker-entrypoint-initdb.d/
