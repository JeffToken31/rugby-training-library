"""Point d’entrée du serveur WSGI : python3 webapp.py ou webapp.application."""

import socket
import socketserver
from wsgiref.simple_server import WSGIServer, make_server

from backend.catalogue import EXERCISES
from backend.config import STATIC_DIR
from backend.http.router import application


class ThreadingWSGIServer(socketserver.ThreadingMixIn, WSGIServer):
    """WSGIServer threadé (un thread par connexion)."""

    daemon_threads = True


HOST = "0.0.0.0"
PORT = 8347



def main():
    # M2 : un client malhonnête (longueur mentière sous le plafond) ne bloque
    # plus la file — un thread par connexion (SQLite ouvert par requête).
    # Python 3.14 : WSGIServer hérite de HTTPServer ; make_server passe le
    # WSGIRequestHandler en position 2 et l'application via set_app.
    server = make_server(HOST, PORT, application, server_class=ThreadingWSGIServer)
    print(f"Lot 1 — Rugby Training Library : http://{HOST}:{PORT}")
    print(f"Vue catalogue : {len(EXERCISES)} fiches ; front statique : {STATIC_DIR}")
    try:
        server.serve_forever()
    except (KeyboardInterrupt, socket.error):
        print("\nArrêt du serveur.")


if __name__ == "__main__":
    main()
