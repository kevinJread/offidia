cmake_minimum_required(VERSION 3.20)

# src/ → ophidian.html 빌드. node tools/build.mjs --keep-doc 을 돌린다.
#
# 문서 보존: 앱은 편집 모드에서 ophidian.html 의 #offidia-doc 블록과 <title> 을 다시 쓰므로,
# 글을 쓴 ophidian.html 에는 src/doc.json 과 다른 문서가 들어 있다. --keep-doc 은 그 둘을 그대로 두고
# 앱(CSS/JS/뼈대)만 src 에서 새로 묶는다. 옵션 없이 돌리면 이 경우 덮어쓰지 않고 멈추고(종료 코드 3),
# --reset-doc 은 문서를 버린다 — 둘 다 이 커맨드의 용도가 아니다.
# ophidian.html 을 시작 문서(src/doc.json)로 되돌리려면 직접 node tools/build.mjs --reset-doc 을 쓸 것.
# ophidian.html 은 버전 관리하지 않는다(.gitignore). 없으면 이 커맨드가 시작 문서로 새로 만든다.
#
# 커맨드는 저장소 루트의 .hecaton/.command 에서만 스캔된다. 워크트리 안의 사본은 git 배포용이니 둘을 같이 고칠 것.
# 대상은 WORKTREE_PATH(커맨드를 실행한 워크스페이스)의 src/ 와 ophidian.html 이다.
#
# execute_process 의 ENCODING 을 빠뜨리지 말 것 — build.mjs 의 한국어 출력(UTF-8)이 깨진다.

set(OFFIDIA_EXECUTE_PROCESS_ENCODING)
if(WIN32)
    set(OFFIDIA_EXECUTE_PROCESS_ENCODING ENCODING UTF-8)
endif()

# hecaton 이 -DWORKTREE_PATH 로 워크스페이스 루트를 넘긴다. cmake -P 로 직접 돌릴 때를 위한 폴백.
if(NOT DEFINED WORKTREE_PATH OR WORKTREE_PATH STREQUAL "")
    get_filename_component(WORKTREE_PATH "${CMAKE_CURRENT_LIST_DIR}/../.." ABSOLUTE)
endif()

set(BUILD_SCRIPT "${WORKTREE_PATH}/tools/build.mjs")
if(NOT EXISTS "${BUILD_SCRIPT}")
    message(FATAL_ERROR "Build script not found: ${BUILD_SCRIPT}")
endif()

find_program(NODE_EXECUTABLE node)
if(NOT NODE_EXECUTABLE)
    message(FATAL_ERROR "node 를 찾지 못했습니다. Node.js 를 설치하거나 PATH 에 넣으세요.")
endif()

if(DEFINED BRANCH_NAME AND NOT BRANCH_NAME STREQUAL "")
    message(STATUS "Building offidia on ${BRANCH_NAME}...")
else()
    message(STATUS "Building offidia in ${WORKTREE_PATH}...")
endif()

# 캡처하지 않는다 — build.mjs 의 출력이 그대로 흐르게 한다.
execute_process(
    COMMAND "${NODE_EXECUTABLE}" "${BUILD_SCRIPT}" --keep-doc
    WORKING_DIRECTORY "${WORKTREE_PATH}"
    RESULT_VARIABLE build_result
    ${OFFIDIA_EXECUTE_PROCESS_ENCODING}
)

if(NOT build_result EQUAL 0)
    message(FATAL_ERROR "Build failed (${build_result})")
endif()

message(STATUS "Build succeeded: ${WORKTREE_PATH}/ophidian.html")
