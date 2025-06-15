from fastapi import APIRouter
from app.controllers.auth_controller import AuthController  # Importation correcte

router = APIRouter(prefix="/auth", tags=["auth"])
controller = AuthController()

router.include_router(controller.router)