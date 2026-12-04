"""Lê o calendário público do iPhone (iCloud) e grava disponibilidade.json com os horários ocupados.

Roda sozinho no GitHub (.github/workflows/agenda.yml) a cada 30 minutos. O link do calendário fica
no segredo AGENDA_ICS do repositório; no arquivo público vão só datas e horários, sem nome de evento.

Formato gerado:
  {"verificado": "2026-12-04", "ocupado": {"2026-12-10": "dia", "2026-12-12": [["14:00", "18:00"]]}}
  "dia" = dia inteiro tomado; lista = intervalos ocupados naquele dia (hora de Aracaju).

Teste: python3 _ferramentas/agenda.py --teste
"""
import json
import os
import sys
import urllib.request
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Maceio")  # Aracaju: UTC-3, sem horário de verão
DIAS_A_FRENTE = 550  # ~18 meses
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def linhas_ics(texto):
    """Desdobra as linhas quebradas do iCalendar (as que começam com espaço continuam a anterior)."""
    saida = []
    for linha in texto.replace("\r\n", "\n").split("\n"):
        if linha[:1] in (" ", "\t") and saida:
            saida[-1] += linha[1:]
        elif linha:
            saida.append(linha)
    return saida


def ler_data(prop, valor):
    """Devolve (datetime em Aracaju, é_dia_inteiro)."""
    params = dict(p.split("=", 1) for p in prop.split(";")[1:] if "=" in p)
    if params.get("VALUE") == "DATE" or len(valor) == 8:
        return datetime.combine(datetime.strptime(valor[:8], "%Y%m%d").date(), time(), FUSO), True
    dt = datetime.strptime(valor.rstrip("Z")[:15], "%Y%m%dT%H%M%S")
    if valor.endswith("Z"):
        dt = dt.replace(tzinfo=ZoneInfo("UTC"))
    else:
        dt = dt.replace(tzinfo=ZoneInfo(params["TZID"]) if "TZID" in params else FUSO)
    return dt.astimezone(FUSO), False


def eventos(texto):
    """(início, fim, dia_inteiro) de cada evento que ocupa horário."""
    ev = None
    for linha in linhas_ics(texto):
        if linha == "BEGIN:VEVENT":
            ev = {}
        elif linha == "END:VEVENT" and ev is not None:
            if "DTSTART" in ev and ev.get("STATUS") != "CANCELLED" and ev.get("TRANSP") != "TRANSPARENT":
                ini, inteiro = ev["DTSTART"]
                if "DTEND" in ev:
                    fim = ev["DTEND"][0]
                else:
                    fim = ini + (timedelta(days=1) if inteiro else timedelta(hours=1))
                yield ini, max(fim, ini), inteiro
            ev = None
        elif ev is not None and ":" in linha:
            prop, valor = linha.split(":", 1)
            nome = prop.split(";")[0]
            if nome in ("DTSTART", "DTEND"):
                ev[nome] = ler_data(prop, valor)
            elif nome in ("STATUS", "TRANSP"):
                ev[nome] = valor.strip()
            # shortcut: eventos que se repetem (RRULE) contam só na 1ª data; tratar se passar a usar "Repetir"


def ocupacao(texto, hoje):
    limite = hoje + timedelta(days=DIAS_A_FRENTE)
    dias = {}
    for ini, fim, inteiro in eventos(texto):
        d = ini.date()
        while datetime.combine(d, time(), FUSO) < fim or d == ini.date():
            if hoje <= d <= limite:
                if inteiro:
                    dias[d] = "dia"
                elif dias.get(d) != "dia":
                    a = max(ini, datetime.combine(d, time(), FUSO))
                    b = min(fim, datetime.combine(d + timedelta(days=1), time(), FUSO))
                    if a < b:
                        dias.setdefault(d, []).append((a.strftime("%H:%M"), "24:00" if b.date() > d else b.strftime("%H:%M")))
            d += timedelta(days=1)
            if inteiro and datetime.combine(d, time(), FUSO) >= fim:
                break
    saida = {}
    for d in sorted(dias):
        v = dias[d]
        if v != "dia":
            juntos = []
            for a, b in sorted(v):  # junta intervalos que se encostam ou sobrepõem
                if juntos and a <= juntos[-1][1]:
                    juntos[-1][1] = max(juntos[-1][1], b)
                else:
                    juntos.append([a, b])
            v = "dia" if juntos == [["00:00", "24:00"]] else juntos
        saida[d.isoformat()] = v
    return saida


def baixar(url):
    url = url.strip().replace("webcal://", "https://", 1)
    pedido = urllib.request.Request(url, headers={"User-Agent": "agenda-site/1.0"})
    with urllib.request.urlopen(pedido, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def testar():
    ics = "\r\n".join([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261210", "DTEND;VALUE=DATE:20261212", "END:VEVENT",  # 10 e 11 inteiros
        "BEGIN:VEVENT", "DTSTART;TZID=America/Sao_Paulo:20261215T140000", "DTEND;TZID=America/Sao_Paulo:20261215T180000", "END:VEVENT",
        "BEGIN:VEVENT", "DTSTART:20261215T200000Z", "DTEND:20261215T", " 220000Z", "END:VEVENT",  # 17h às 19h em Aracaju; linha dobrada
        "BEGIN:VEVENT", "DTSTART:20261220T220000", "DTEND:20261221T020000", "END:VEVENT",  # atravessa a meia-noite
        "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261224", "STATUS:CANCELLED", "END:VEVENT",
        "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261101", "END:VEVENT",  # passado: ignorado
        "END:VCALENDAR",
    ])
    r = ocupacao(ics, date(2026, 12, 4))
    esperado = {
        "2026-12-10": "dia", "2026-12-11": "dia",
        "2026-12-15": [["14:00", "19:00"]],
        "2026-12-20": [["22:00", "24:00"]], "2026-12-21": [["00:00", "02:00"]],
    }
    assert r == esperado, r
    print("teste ok")


if __name__ == "__main__":
    if "--teste" in sys.argv:
        testar()
        sys.exit()
    hoje = datetime.now(FUSO).date()
    url = os.environ.get("AGENDA_ICS", "").strip()
    ocupado = ocupacao(baixar(url), hoje) if url else {}  # sem link ainda: todos os dias livres
    dados = {"verificado": hoje.isoformat(), "ocupado": ocupado}  # a data muda 1x por dia e mantém o robô ativo
    with open(os.path.join(RAIZ, "disponibilidade.json"), "w") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    print(len(ocupado), "dias com horário ocupado")
