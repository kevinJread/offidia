cmake_minimum_required(VERSION 3.20)

# 빌드하고 브라우저로 열기. Build 커맨드(Build.cmake — node tools/build.mjs --keep-doc)를 그대로 돌린 뒤
# WORKTREE_PATH 의 ophidian.html 을 브라우저로 연다. 빌드가 실패하면 열지 않는다.
#
# 브라우저: 기본은 OS 의 기본 브라우저(.html 을 여는 프로그램). 편집 모드의 "파일에 바로 저장"은 File System Access API 가
# 있는 Chrome · Edge 에서만 되므로, 기본 브라우저가 다르면 환경변수 OFFIDIA_BROWSER 에 브라우저 실행 파일 경로를 준다
# (예: C:/Program Files/Google/Chrome/Application/chrome.exe). 브라우저가 끝날 때까지 기다리지 않는다.
#
# 커맨드는 저장소 루트의 .hecaton/.command 에서만 스캔된다. 워크트리 안의 사본은 git 배포용이니 둘을 같이 고칠 것.
# 빌드 단계는 같은 폴더의 Build.cmake 를 include 한다(문서 보존 등 빌드 규칙은 그쪽 주석 참고).

set(BUILD_COMMAND_SCRIPT "${CMAKE_CURRENT_LIST_DIR}/Build.cmake")
if(NOT EXISTS "${BUILD_COMMAND_SCRIPT}")
    message(FATAL_ERROR "Build command not found: ${BUILD_COMMAND_SCRIPT}")
endif()
# WORKTREE_PATH 폴백 · node 찾기 · 빌드 · 실패 시 FATAL_ERROR 까지 Build.cmake 가 한다.
include("${BUILD_COMMAND_SCRIPT}")

set(OFFIDIA_HTML "${WORKTREE_PATH}/ophidian.html")
if(NOT EXISTS "${OFFIDIA_HTML}")
    message(FATAL_ERROR "Built file not found: ${OFFIDIA_HTML}")
endif()

if(DEFINED ENV{OFFIDIA_BROWSER} AND NOT "$ENV{OFFIDIA_BROWSER}" STREQUAL "")
    set(browser "$ENV{OFFIDIA_BROWSER}")
    if(NOT EXISTS "${browser}")
        message(FATAL_ERROR "OFFIDIA_BROWSER 의 브라우저를 찾지 못했습니다: ${browser}")
    endif()
    message(STATUS "Opening ${OFFIDIA_HTML} in ${browser}...")
else()
    set(browser "")
    message(STATUS "Opening ${OFFIDIA_HTML} in the default browser...")
endif()

# 브라우저를 띄우고 바로 돌아온다(브라우저 프로세스가 끝나기를 기다리면 커맨드가 끝나지 않는다).
if(WIN32)
    file(TO_NATIVE_PATH "${OFFIDIA_HTML}" target)
    if(browser STREQUAL "")
        set(open_command cmd /c start "" "${target}")
    else()
        file(TO_NATIVE_PATH "${browser}" browser)
        set(open_command cmd /c start "" "${browser}" "${target}")
    endif()
elseif(APPLE)
    if(browser STREQUAL "")
        set(open_command open "${OFFIDIA_HTML}")
    else()
        set(open_command open -a "${browser}" "${OFFIDIA_HTML}")
    endif()
else()
    if(browser STREQUAL "")
        set(browser xdg-open)
    endif()
    set(open_command sh -c "\"$0\" \"$1\" >/dev/null 2>&1 &" "${browser}" "${OFFIDIA_HTML}")
endif()

execute_process(
    COMMAND ${open_command}
    RESULT_VARIABLE open_result
)
if(NOT open_result EQUAL 0)
    message(FATAL_ERROR "브라우저를 열지 못했습니다 (${open_result}): ${OFFIDIA_HTML}")
endif()

message(STATUS "Opened: ${OFFIDIA_HTML}")
