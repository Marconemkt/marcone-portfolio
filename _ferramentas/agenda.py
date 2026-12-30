"""Lê o calendário público do iPhone (iCloud) e grava disponibilidade.json com os horários ocupados.

Roda no GitHub (.github/workflows/agenda.yml). O link do calendário fica no segredo AGENDA_ICS.
O arquivo público só recebe datas e horários. Os nomes seguem apenas para a Central privada.

Formato gerado:
  {"verificado": "2026-12-04", "ocupado": {"2026-12-10": "dia", "2026-12-12": [["14:00", "18:00"]]}}
  "dia" = dia inteiro tomado; lista = intervalos ocupados naquele dia (hora de Aracaju).

Teste: python3 _ferramentas/agenda.py --teste
"""
import json
import os
import re
import sys
import urllib.parse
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


def nome_ics(valor):
    texto = re.sub(r"\\([nN,;\\])", lambda m: " " if m[1].lower() == "n" else m[1], valor)
    return " ".join(texto.split())[:240]


def eventos(texto):
    """(início, fim, dia_inteiro, título) de cada evento que ocupa horário."""
    ev = None
    profundidade = 0
    for linha in linhas_ics(texto):
        if ev is None and linha == "BEGIN:VEVENT":
            ev = {}
        elif ev is not None and linha.startswith("BEGIN:"):
            profundidade += 1
        elif ev is not None and linha.startswith("END:") and profundidade:
            profundidade -= 1
        elif linha == "END:VEVENT" and ev is not None:
            if "DTSTART" in ev and ev.get("STATUS") != "CANCELLED" and ev.get("TRANSP") != "TRANSPARENT":
                ini, inteiro = ev["DTSTART"]
                fim = ev["DTEND"][0] if "DTEND" in ev else ini + (timedelta(days=1) if inteiro else timedelta(hours=1))
                yield ini, max(fim, ini), inteiro, ev.get("SUMMARY", "")
            ev = None
        elif ev is not None and not profundidade and ":" in linha:
            prop, valor = linha.split(":", 1)
            nome = prop.split(";")[0]
            if nome in ("DTSTART", "DTEND"):
                ev[nome] = ler_data(prop, valor)
            elif nome in ("STATUS", "TRANSP"):
                ev[nome] = valor.strip()
            elif nome == "SUMMARY":
                ev[nome] = nome_ics(valor)
            # RRULE continua usando apenas a data explícita no feed, como na disponibilidade pública.


def intervalos(texto, hoje):
    limite = hoje + timedelta(days=DIAS_A_FRENTE)
    for ini, fim, inteiro, titulo in eventos(texto):
        d = max(hoje, ini.date())
        while d <= limite:
            meia_noite = datetime.combine(d, time(), FUSO)
            if meia_noite >= fim and d != ini.date():
                break
            a, b = max(ini, meia_noite), min(fim, meia_noite + timedelta(days=1))
            if inteiro:
                yield d, True, "00:00", "24:00", titulo
            elif a < b:
                inicio = a.strftime("%H:%M")
                fim_hora = "24:00" if b.date() > d else b.strftime("%H:%M")
                if inicio < fim_hora:
                    yield d, False, inicio, fim_hora, titulo
            d += timedelta(days=1)


def agenda_privada(texto, hoje):
    # Não mesclar intervalos sobrepostos: cada evento conserva seu próprio nome e horário.
    dias = {}
    for d, inteiro, a, b, titulo in intervalos(texto, hoje):
        dias.setdefault(d.isoformat(), []).append({"titulo": titulo, "inicio": a, "fim": b, "dia_inteiro": inteiro})
    return dias


def ocupacao(texto, hoje):
    dias = {}
    for d, inteiro, a, b, _ in intervalos(texto, hoje):
        if inteiro:
            dias[d] = "dia"
        elif dias.get(d) != "dia":
            dias.setdefault(d, []).append((a, b))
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


ENDPOINT = "https://oemarblsgipnepmcszcb.supabase.co/functions/v1/central-agenda-sync"


def sincronizar_privado(dias, hoje):
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&" + urllib.parse.urlencode({"audience": ENDPOINT})
    pedido = urllib.request.Request(url, headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(pedido, timeout=20) as resposta:
        token = json.load(resposta)["value"]
    corpo = json.dumps({"verificado": hoje.isoformat(), "dias": dias}, ensure_ascii=False).encode()
    pedido = urllib.request.Request(ENDPOINT, data=corpo, headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    with urllib.request.urlopen(pedido, timeout=30) as resposta:
        if resposta.status != 204:
            raise RuntimeError("Resposta inesperada da Central")


def testar():
    ics = "\r\n".join([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261210", "DTEND;VALUE=DATE:20261212", "END:VEVENT",  # 10 e 11 inteiros
        "BEGIN:VEVENT", "DTSTART;TZID=America/Sao_Paulo:20261215T140000", "DTEND;TZID=America/Sao_Paulo:20261215T180000",
        r"SUMMARY:Cobertura\, Parte 1", "  — Aracaju", "BEGIN:VALARM", "SUMMARY:Alarme", "END:VALARM", "END:VEVENT",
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
    privada = agenda_privada(ics, date(2026, 12, 4))
    assert privada["2026-12-15"] == [
        {"titulo": "Cobertura, Parte 1 — Aracaju", "inicio": "14:00", "fim": "18:00", "dia_inteiro": False},
        {"titulo": "", "inicio": "17:00", "fim": "19:00", "dia_inteiro": False},
    ]
    assert privada["2026-12-11"][0]["dia_inteiro"] and "2026-12-12" not in privada
    assert "2026-12-24" not in privada and "Cobertura" not in json.dumps(r)
    print("teste ok")


if __name__ == "__main__":
    if "--teste" in sys.argv:
        testar()
        sys.exit()
    hoje = datetime.now(FUSO).date()
    url = os.environ.get("AGENDA_ICS", "").strip()
    if not url:
        sys.exit("Agenda: configuração do iCloud indisponível; nenhum dado alterado.")
    try:
        texto = baixar(url)
        if not texto.lstrip().startswith("BEGIN:VCALENDAR") or not texto.rstrip().endswith("END:VCALENDAR"):
            raise ValueError("Formato inválido")
        if "--somente-privado" not in sys.argv:
            dados = {"verificado": hoje.isoformat(), "ocupado": ocupacao(texto, hoje)}
            with open(os.path.join(RAIZ, "disponibilidade.json"), "w", encoding="utf-8") as f:
                json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
            print(len(dados["ocupado"]), "dias com horário ocupado")
    except Exception:
        sys.exit("Agenda: não foi possível ler a disponibilidade do iCloud.")
    if "--sincronizar-privado" in sys.argv or "--somente-privado" in sys.argv:
        try:
            sincronizar_privado(agenda_privada(texto, hoje), hoje)
            print("Agenda privada sincronizada.")
        except Exception as erro:
            codigo = getattr(erro, "code", None)
            sys.exit(f"Agenda: não foi possível sincronizar a Central (HTTP {codigo})." if isinstance(codigo, int) else "Agenda: não foi possível sincronizar a Central.")
